// @ts-nocheck
import {
    Context, Handler, SystemModel, Logger
} from 'hydrooj';

// 导入设置相关
const { Setting, SystemSetting } = global.Hydro.model.setting;

// 腾讯云验证码SDK
const tencentcloud = require('tencentcloud-sdk-nodejs-captcha');
const CaptchaClient = tencentcloud.captcha.v20190722.Client;

const logger = new Logger('tencent-captcha');

// ============ 类型声明 ============
interface CaptchaVerifyResult {
    success: boolean;
    errorCode?: number;
    errorMessage?: string;
}

// ============ 系统设置键 ============
const SETTING_PREFIX = 'tencent-captcha';
const SETTINGS = {
    enabled: `${SETTING_PREFIX}.enabled`,
    captchaAppId: `${SETTING_PREFIX}.captchaAppId`,
    appSecretKey: `${SETTING_PREFIX}.appSecretKey`,
    secretId: `${SETTING_PREFIX}.secretId`,
    secretKey: `${SETTING_PREFIX}.secretKey`,
};

// 立即注册系统设置（在模块加载时执行，而非 apply 中）
SystemSetting(
    Setting('setting_tencent_captcha', SETTINGS.enabled, false, 'boolean', 
        'tencent-captcha.enabled', 'tencent-captcha.enabled.desc'),
    Setting('setting_tencent_captcha', SETTINGS.captchaAppId, '', 'text',
        'tencent-captcha.captchaAppId', 'tencent-captcha.captchaAppId.desc'),
    Setting('setting_tencent_captcha', SETTINGS.appSecretKey, '', 'password',
        'tencent-captcha.appSecretKey', 'tencent-captcha.appSecretKey.desc'),
    Setting('setting_tencent_captcha', SETTINGS.secretId, '', 'text',
        'tencent-captcha.secretId', 'tencent-captcha.secretId.desc'),
    Setting('setting_tencent_captcha', SETTINGS.secretKey, '', 'password',
        'tencent-captcha.secretKey', 'tencent-captcha.secretKey.desc'),
);

// ============ 验证码验证模型 ============
class TencentCaptchaModel {
    /**
     * 验证腾讯云验证码票据
     */
    static async verifyTicket(
        ticket: string,
        randstr: string,
        userIp: string
    ): Promise<CaptchaVerifyResult> {
        // 获取配置
        const enabled = SystemModel.get(SETTINGS.enabled);
        if (!enabled) {
            // 未启用验证码，直接通过
            return { success: true };
        }

        const captchaAppId = SystemModel.get(SETTINGS.captchaAppId);
        const appSecretKey = SystemModel.get(SETTINGS.appSecretKey);
        const secretId = SystemModel.get(SETTINGS.secretId);
        const secretKey = SystemModel.get(SETTINGS.secretKey);

        // 检查配置完整性
        if (!captchaAppId || !appSecretKey || !secretId || !secretKey) {
            logger.warn('Tencent Captcha configuration incomplete, skipping verification');
            return { success: true };
        }

        // 处理容灾票据 - trerror_ 开头的票据直接通过
        if (ticket.startsWith('trerror_')) {
            logger.info(`Disaster recovery ticket accepted: ${ticket}`);
            return { success: true };
        }

        // 检查票据是否为空
        if (!ticket || !randstr) {
            return {
                success: false,
                errorCode: -1,
                errorMessage: '验证码票据为空，请完成人机验证'
            };
        }

        try {
            // 创建腾讯云客户端
            const client = new CaptchaClient({
                credential: {
                    secretId: secretId,
                    secretKey: secretKey,
                },
                region: '',  // 验证码服务不需要指定地域
                profile: {
                    httpProfile: {
                        endpoint: 'captcha.tencentcloudapi.com',
                    },
                },
            });

            // 调用 DescribeCaptchaResult 接口
            const params = {
                CaptchaType: 9,  // 固定值9，表示验证码类型
                Ticket: ticket,
                UserIp: userIp,
                Randstr: randstr,
                CaptchaAppId: parseInt(captchaAppId, 10),
                AppSecretKey: appSecretKey,
            };

            const response = await client.DescribeCaptchaResult(params);

            // CaptchaCode 为 1 表示验证通过
            if (response.CaptchaCode === 1) {
                logger.info(`Captcha verification passed for IP: ${userIp}`);
                return { success: true };
            } else {
                logger.warn(`Captcha verification failed: code=${response.CaptchaCode}, msg=${response.CaptchaMsg}`);
                return {
                    success: false,
                    errorCode: response.CaptchaCode,
                    errorMessage: response.CaptchaMsg || '验证码验证失败'
                };
            }
        } catch (error: any) {
            logger.error('Captcha verification error:', error);
            // 出错时为了不影响用户，可以选择放行或拒绝
            // 这里选择拒绝，确保安全性
            return {
                success: false,
                errorCode: -2,
                errorMessage: '验证码服务异常，请稍后重试'
            };
        }
    }

    /**
     * 检查是否启用验证码
     */
    static isEnabled(): boolean {
        return !!SystemModel.get(SETTINGS.enabled);
    }

    /**
     * 获取验证码AppId（前端使用）
     */
    static getCaptchaAppId(): string {
        return SystemModel.get(SETTINGS.captchaAppId) || '';
    }
}

// ============ Handler层拦截器 ============
/**
 * 验证码验证层 - 拦截POST请求进行验证码校验
 */
async function captchaVerificationLayer(
    this: Handler,
    prepareHandler: () => Promise<void>
) {
    // 先执行原有的 prepare
    await prepareHandler();

    // 只在POST请求时验证
    if (this.request.method !== 'POST') return;

    // 检查是否启用验证码
    if (!TencentCaptchaModel.isEnabled()) return;

    // 从请求体中获取验证码票据
    const { captchaTicket, captchaRandstr } = this.request.body;

    // 获取用户IP
    const userIp = this.request.ip || this.request.headers['x-forwarded-for'] || '127.0.0.1';
    const ip = Array.isArray(userIp) ? userIp[0] : userIp;

    // 验证票据
    const result = await TencentCaptchaModel.verifyTicket(
        captchaTicket || '',
        captchaRandstr || '',
        ip
    );

    if (!result.success) {
        throw new Error(result.errorMessage || '人机验证失败');
    }
}

// ============ 插件导出 ============
export async function apply(ctx: Context) {
    ctx.withHandlerClass('UserLoginHandler', (UserLoginHandler) => {
        return class extends UserLoginHandler {
            async prepare() {
                await captchaVerificationLayer.call(this, super.prepare.bind(this));
            }
        };
    });

    ctx.withHandlerClass('UserRegisterHandler', (UserRegisterHandler) => {
        return class extends UserRegisterHandler {
            async prepare() {
                await captchaVerificationLayer.call(this, super.prepare.bind(this));
            }
        };
    });

    ctx.i18n.load('zh', {
        'setting_tencent_captcha': '腾讯云验证码',
        'tencent-captcha.enabled': '启用腾讯云验证码',
        'tencent-captcha.enabled.desc': '是否在登录和注册页面启用腾讯云天御验证码',
        'tencent-captcha.captchaAppId': '验证码 AppId',
        'tencent-captcha.captchaAppId.desc': '腾讯云验证码的 CaptchaAppId，在验证码控制台获取',
        'tencent-captcha.appSecretKey': '验证码 AppSecretKey',
        'tencent-captcha.appSecretKey.desc': '腾讯云验证码的 AppSecretKey，在验证码控制台获取',
        'tencent-captcha.secretId': '腾讯云 SecretId',
        'tencent-captcha.secretId.desc': '腾讯云 API 密钥的 SecretId，在访问管理控制台获取',
        'tencent-captcha.secretKey': '腾讯云 SecretKey',
        'tencent-captcha.secretKey.desc': '腾讯云 API 密钥的 SecretKey，在访问管理控制台获取',
        'captcha.verify.failed': '人机验证失败，请重试',
        'captcha.verify.required': '请完成人机验证',
        'captcha.loading': '正在加载验证码...',
        'captcha.click.to.verify': '点击进行人机验证',
        'captcha.verified': '验证成功',
    });

    ctx.i18n.load('en', {
        'setting_tencent_captcha': 'Tencent Cloud Captcha',
        'tencent-captcha.enabled': 'Enable Tencent Captcha',
        'tencent-captcha.enabled.desc': 'Enable Tencent Cloud Captcha on login and registration pages',
        'tencent-captcha.captchaAppId': 'Captcha AppId',
        'tencent-captcha.captchaAppId.desc': 'CaptchaAppId from Tencent Cloud Captcha Console',
        'tencent-captcha.appSecretKey': 'Captcha AppSecretKey',
        'tencent-captcha.appSecretKey.desc': 'AppSecretKey from Tencent Cloud Captcha Console',
        'tencent-captcha.secretId': 'Tencent Cloud SecretId',
        'tencent-captcha.secretId.desc': 'API SecretId from Tencent Cloud CAM Console',
        'tencent-captcha.secretKey': 'Tencent Cloud SecretKey',
        'tencent-captcha.secretKey.desc': 'API SecretKey from Tencent Cloud CAM Console',
        'captcha.verify.failed': 'Captcha verification failed, please try again',
        'captcha.verify.required': 'Please complete the captcha verification',
        'captcha.loading': 'Loading captcha...',
        'captcha.click.to.verify': 'Click to verify',
        'captcha.verified': 'Verified',
    });
}
