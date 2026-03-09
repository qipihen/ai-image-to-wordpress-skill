---
name: ai-image-to-wordpress
description: Generate images via OpenRouter (default google/gemini-3.1-flash-image-preview) and upload to WordPress with SEO filename, local compression, and readable Alt text in a low-API-call workflow. Supports 5 sites: soulinconn, gudacable, lvtongclean, apscable, prosafenutra.
---

# AI Image to WordPress

Generate images via OpenRouter and upload directly to WordPress media library.

## Script Directory

**Important**: All scripts are located in the `scripts/` subdirectory of this skill.

**Agent Execution Instructions**:
1. Determine this SKILL.md file's directory path as `SKILL_DIR`
2. Script path = `${SKILL_DIR}/scripts/<script-name>.js`
3. Replace all `${SKILL_DIR}` in this document with the actual path

**Script Reference**:
| Script | Purpose |
|--------|---------|
| `scripts/generate.js` | Generate image and upload to WordPress |

## Prerequisites

- Node.js installed
- `OPENROUTER_API_KEY` environment variable set (required, unless `--api-key` is passed)
- WordPress credentials set via environment variables (one user/password pair per site)
- macOS recommended (script uses `sips` to convert PNG/WebP/GIF to JPEG for `.jpg` URLs)

### Setting up OpenRouter API Key

1. Go to [OpenRouter Keys](https://openrouter.ai/settings/keys)
2. Create an API key
3. Set the environment variable:
   ```bash
   export OPENROUTER_API_KEY="your-api-key-here"
   ```

### Setting up WordPress Credentials

For each site, set:

- `AIWP_WP_USER_<SITE_KEY>`
- `AIWP_WP_PASSWORD_<SITE_KEY>`

Example:

```bash
export AIWP_WP_USER_PROSAFENUTRA="your-wp-username"
export AIWP_WP_PASSWORD_PROSAFENUTRA="your-wp-app-password"
```

## Supported WordPress Sites

| Site | Domain |
|------|--------|
| soulinconn | www.soulinconn.com |
| gudacable | www.gudacable.com |
| lvtongclean | lvtongclean.com |
| apscable | apscable.com |
| prosafenutra | prosafenutra.com |

## Usage

```bash
# Set API key first
export OPENROUTER_API_KEY="your-openrouter-api-key"
export AIWP_WP_USER_PROSAFENUTRA="your-wp-username"
export AIWP_WP_PASSWORD_PROSAFENUTRA="your-wp-app-password"

# Generate image and upload to WordPress (default model)
node /Users/zacharykent/.claude/skills/ai-image-to-wordpress/scripts/generate.js "A beautiful sunset over mountains" --site prosafenutra

# Specify model explicitly
node /Users/zacharykent/.claude/skills/ai-image-to-wordpress/scripts/generate.js "A cute cat" --site prosafenutra --model google/gemini-3.1-flash-image-preview

# Optional custom filename keywords (will still be converted to SEO format)
node /Users/zacharykent/.claude/skills/ai-image-to-wordpress/scripts/generate.js "Product photo for supplement bottle" --site prosafenutra --filename supplement-bottle

# Tune image size/quality and set alt text manually (optional)
node /Users/zacharykent/.claude/skills/ai-image-to-wordpress/scripts/generate.js "Product photo for supplement bottle" --site prosafenutra --target-kb 260 --max-width 1600 --quality 88 --min-quality 78 --alt "Supplement bottle product photo on white background"

# Featured image safe profile (recommended for blog featured image)
node /Users/zacharykent/.claude/skills/ai-image-to-wordpress/scripts/generate.js "A clean hero image for health blog article" --site prosafenutra --usage featured --aspect-ratio 16:9
```

## Options

| Option | Description |
|--------|-------------|
| `<prompt>` | Image generation prompt (required) |
| `--site <name>` | WordPress site: soulinconn, gudacable, lvtongclean, apscable, prosafenutra (required) |
| `--filename <name>` | Optional keyword source for filename (always converted to SEO format) |
| `--api-key <key>` | OpenRouter API key (optional, uses `OPENROUTER_API_KEY` env var if not provided) |
| `--model <model>` | OpenRouter image model (optional, default: `google/gemini-3.1-flash-image-preview`) |
| `--alt <text>` | Optional Alt text override. If omitted, readable Alt is generated from prompt locally (no extra AI call) |
| `--usage <type>` | Output scenario profile: `content` (default), `featured`, `hero` |
| `--target-kb <kb>` | Target file size in KB (default: `350`) |
| `--max-width <px>` | Max image width/height for web delivery (default: `1920`) |
| `--min-width <px>` | Width floor used by optimizer to avoid over-shrinking (profile-based default) |
| `--quality <1-100>` | Initial JPEG quality for local compression (default: `88`) |
| `--min-quality <1-100>` | Lowest JPEG quality allowed during size reduction (default: `78`) |
| `--aspect-ratio <w:h>` | Optional generation ratio hint, e.g. `16:9`, `4:3`, `1:1` |

## Default Model

- `google/gemini-3.1-flash-image-preview` (default, recommended)

You can override it with `--model` and use any OpenRouter model that supports image output.
If a model is unavailable for your account/region, OpenRouter will return a clear error.

## API Endpoint

This skill uses OpenRouter Chat Completions API for image generation:

- `POST https://openrouter.ai/api/v1/chat/completions`
- Uses `modalities: ["image", "text"]`
- Parses generated image from `choices[0].message.images`

## Low API Call Workflow

The script minimizes API calls:

1. 1x OpenRouter call to generate image
2. Local image optimization with macOS `sips` (no API call)
3. 1x WordPress media upload call with file + `alt_text` in the same request

No second AI call is used for Alt generation.

## SEO Filename Rules

Generated filename is always SEO-friendly and follows:

- Format: `{keywords}-{timestamp}.jpg`
- English letters/numbers/hyphens only
- Includes site + prompt/custom keywords
- Example: `prosafenutra-supplement-bottle-1234567890.jpg`
- If model returns PNG/WebP/GIF, script auto-converts to JPEG before upload so WordPress URL stays `.jpg`

## Local Image Optimization

To balance quality and page speed, optimization is done locally:

- Convert to JPEG
- Resize down if dimensions exceed `--max-width`
- Never shrink below `--min-width` floor (prevents overly small featured images)
- Compress iteratively from `--quality` down to `--min-quality` until near `--target-kb`
- If still too large, reduce dimensions gradually

This avoids extra API cost while keeping visual quality high for web use.

## Alt Text Rules

- Alt text is always included in the WordPress media upload request
- If `--alt` is provided, that value is used
- Otherwise, script generates a readable Alt from prompt locally (trimmed, sentence-like, length-limited)

## Featured Image Guidance

For blog featured images and page hero banners:

- Use `--usage featured` (or `--usage hero` for wider sections)
- Prefer setting `--aspect-ratio` to match theme expectations (`16:9` is common)
- Keep `--min-width` at or above your theme's featured image width requirement
- Script will warn if source image is below `--min-width` (it will not upscale automatically to avoid quality loss)

## Output

The script will:
1. Generate image using OpenRouter API
2. Decode/download image data
3. Optimize image locally for web size and quality
4. Upload to WordPress media library (with Alt text)
5. Return the WordPress image URL (core output)

Example output:
```
🖼️ AI Image to WordPress
========================

🎨 Generating image with model: google/gemini-3.1-flash-image-preview
   Prompt: A beautiful sunset
✅ Image generated (1200.0 KB -> 260.0 KB, -78.3%)
🧰 Optimization: max-width=1600px, quality=88, target=260KB
📝 SEO Filename: prosafenutra-beautiful-sunset-1234567890.jpg
🏷️ Alt Text: A beautiful sunset over mountains

📤 Uploading to WordPress: https://prosafenutra.com
✅ Image uploaded successfully!
🆔 Media ID: 1234

🖼️ WordPress Image URL: https://prosafenutra.com/wp-content/uploads/2026/02/image-123456.jpg
🏷️ WordPress Alt Text: A beautiful sunset over mountains
📝 You can use this URL in your content
WORDPRESS_IMAGE_URL=https://prosafenutra.com/wp-content/uploads/2026/02/image-123456.jpg
```
