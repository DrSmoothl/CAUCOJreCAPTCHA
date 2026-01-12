# HydroOJ 腾讯云验证码插件

为 HydroOJ 登录和注册页面添加腾讯云天御验证码（行为验证码）。

## 功能

- 支持弹窗登录、独立登录页面、注册页面
- 前端验证：未完成验证时禁用提交按钮
- 后端验证：通过腾讯云 API 校验票据
- 支持容灾票据自动放行
- 可在管理后台动态开关

## 安装

```bash
# 添加插件
hydrooj addon add /path/to/CAUCOJreCAPTCHA

# 安装依赖
cd /path/to/CAUCOJreCAPTCHA
npm install --production

# 重启 HydroOJ
pm2 restart hydrooj
```

## 配置

在 HydroOJ 管理后台 → 系统设置 中找到「腾讯云验证码」分组，配置以下参数：

| 参数 | 说明 |
|------|------|
| 启用腾讯云验证码 | 开关 |
| 验证码 AppId | 腾讯云验证码控制台获取 |
| 验证码 AppSecretKey | 腾讯云验证码控制台获取 |
| 腾讯云 SecretId | 腾讯云访问管理控制台获取 |
| 腾讯云 SecretKey | 腾讯云访问管理控制台获取 |

## 获取腾讯云密钥

1. **验证码 AppId / AppSecretKey**
   - 登录 [腾讯云验证码控制台](https://console.cloud.tencent.com/captcha)
   - 创建验证应用，获取 CaptchaAppId 和 AppSecretKey

2. **SecretId / SecretKey**
   - 登录 [腾讯云访问管理控制台](https://console.cloud.tencent.com/cam/capi)
   - 创建或查看 API 密钥

## 文件结构

```
CAUCOJreCAPTCHA/
├── index.ts                 # 插件入口
├── package.json
├── tsconfig.json
└── templates/
    ├── user_login.html      # 独立登录页
    ├── user_register.html   # 注册页
    └── partials/
        └── login_dialog.html # 弹窗登录
```

## License

MIT
