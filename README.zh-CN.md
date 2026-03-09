# AI Image to WordPress Skill

[English](README.md)

这是一个用于 Claude/Codex 的技能：通过 OpenRouter 生成图片，进行本地压缩优化，上传到 WordPress 媒体库，并返回可直接复用的图片 URL。

## SEO 关键词

AI 图片上传 WordPress、OpenRouter 生图、WordPress 媒体库自动上传、SEO 图片文件名、自动 Alt 标签、特色图工作流

## 核心能力

- 使用 OpenRouter `chat/completions` 进行文生图
- 默认模型：`google/gemini-3.1-flash-image-preview`
- 本地优化（质量、宽度、目标体积），尽量保证画质并减小体积
- SEO 文件名：`{site}-{keywords}-{timestamp}.jpg`
- Alt 文本可手动传入或基于提示词自动生成
- 上传到 WordPress 并输出最终 URL

## 技能文件

- `SKILL.md`
- `scripts/generate.js`

## 前置要求

- Node.js 18+
- OpenRouter API Key
- 按站点配置 WordPress 环境变量凭据

## 环境变量示例

```bash
export OPENROUTER_API_KEY="your-openrouter-key"
export AIWP_WP_USER_PROSAFENUTRA="your-wp-user"
export AIWP_WP_PASSWORD_PROSAFENUTRA="your-wp-app-password"
```

## 命令示例

```bash
node scripts/generate.js "A clean health supplement hero image" \
  --site prosafenutra \
  --usage featured \
  --aspect-ratio 16:9
```

## 输出示例

- `WORDPRESS_IMAGE_URL=https://example.com/wp-content/uploads/...jpg`

## 验证命令

```bash
node --check scripts/generate.js
```

## 作者

- GitHub: [qipihen](https://github.com/qipihen)
