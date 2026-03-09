# AI Image to WordPress Skill

[中文说明](README.zh-CN.md)

A Claude/Codex skill for generating images with OpenRouter, optimizing image size locally, uploading to WordPress Media Library, and returning a reusable image URL.

## SEO Keywords

AI image to WordPress, OpenRouter image generation, WordPress media upload automation, SEO image filename, automatic alt text, featured image workflow

## Core Capability

- Text-to-image generation via OpenRouter (`chat/completions`)
- Default model: `google/gemini-3.1-flash-image-preview`
- Local optimization (quality + width + target size) to reduce bandwidth without obvious quality loss
- SEO filename: `{site}-{keywords}-{timestamp}.jpg`
- Readable Alt text (manual override or prompt-based)
- WordPress upload and direct URL output

## Skill Files

- `SKILL.md`
- `scripts/generate.js`

## Prerequisites

- Node.js 18+
- OpenRouter API key
- WordPress app credentials by site via environment variables

## Environment Setup

```bash
export OPENROUTER_API_KEY="your-openrouter-key"
export AIWP_WP_USER_PROSAFENUTRA="your-wp-user"
export AIWP_WP_PASSWORD_PROSAFENUTRA="your-wp-app-password"
```

## Example Command

```bash
node scripts/generate.js "A clean health supplement hero image" \
  --site prosafenutra \
  --usage featured \
  --aspect-ratio 16:9
```

## Output Example

- `WORDPRESS_IMAGE_URL=https://example.com/wp-content/uploads/...jpg`

## Verification

```bash
node --check scripts/generate.js
```

## Author

- GitHub: [qipihen](https://github.com/qipihen)
