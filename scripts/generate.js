/**
 * AI Image to WordPress Generator
 * Generate images via OpenRouter and upload to WordPress
 */

const { mkdtemp, readFile, rm, stat, writeFile } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const SITES = {
  soulinconn: { url: "https://www.soulinconn.com" },
  gudacable: { url: "https://www.gudacable.com" },
  lvtongclean: { url: "https://lvtongclean.com" },
  apscable: { url: "https://apscable.com" },
  prosafenutra: { url: "https://prosafenutra.com" }
};

const OPENROUTER_API_BASE = "https://openrouter.ai/api/v1";
const DEFAULT_MODEL = "google/gemini-3.1-flash-image-preview";
const DEFAULT_MAX_WIDTH = 1920;
const DEFAULT_TARGET_KB = 350;
const DEFAULT_JPEG_QUALITY = 88;
const DEFAULT_MIN_JPEG_QUALITY = 78;
const USAGE_PROFILES = {
  content: {
    maxWidth: 1920,
    minWidth: 1200,
    targetKb: 350,
    quality: 88,
    minQuality: 78
  },
  featured: {
    maxWidth: 2400,
    minWidth: 1600,
    targetKb: 500,
    quality: 90,
    minQuality: 80
  },
  hero: {
    maxWidth: 2560,
    minWidth: 1920,
    targetKb: 700,
    quality: 90,
    minQuality: 82
  }
};
const execFileAsync = promisify(execFile);

function parseArgs() {
  const args = process.argv.slice(2);
  const result = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      if (i + 1 < args.length && !args[i + 1].startsWith("--")) {
        result[key] = args[i + 1];
        i++;
      } else {
        result[key] = true;
      }
    } else if (!result.prompt) {
      result.prompt = arg;
    }
  }

  if (!result.prompt) {
    console.error("Error: Prompt is required");
    console.error("Usage: node generate.js <prompt> --site <site> [--filename <name>] [--api-key <key>] [--model <model>] [--alt <text>] [--usage <content|featured|hero>] [--max-width <px>] [--min-width <px>] [--target-kb <kb>] [--quality <1-100>] [--min-quality <1-100>] [--aspect-ratio <ratio>]");
    process.exit(1);
  }

  if (!result.site) {
    console.error("Error: --site is required");
    console.error("Available sites:", Object.keys(SITES).join(", "));
    process.exit(1);
  }

  return result;
}

function envKeyForSite(site) {
  return String(site || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_");
}

function getSiteAuth(site) {
  const suffix = envKeyForSite(site);
  const user = process.env[`AIWP_WP_USER_${suffix}`] || "";
  const password = process.env[`AIWP_WP_PASSWORD_${suffix}`] || "";
  return { user, password, suffix };
}

function resolveUsageProfile(rawUsage) {
  const usage = (rawUsage || "content").toLowerCase();
  if (!USAGE_PROFILES[usage]) {
    throw new Error(`Invalid --usage value: ${rawUsage}. Allowed: content, featured, hero`);
  }
  return { usage, profile: USAGE_PROFILES[usage] };
}

function normalizeAspectRatio(rawValue) {
  if (!rawValue) return null;
  const value = String(rawValue).trim();
  if (!/^\d+(\.\d+)?:\d+(\.\d+)?$/.test(value)) {
    throw new Error(`Invalid --aspect-ratio value: ${rawValue}. Example: 16:9`);
  }
  return value;
}

function parseIntOption(value, fallback, name, min, max) {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid --${name} value: ${value}`);
  }
  if (parsed < min || parsed > max) {
    throw new Error(`--${name} must be between ${min} and ${max}. Received: ${parsed}`);
  }
  return parsed;
}

function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function extractImageUrlFromResponse(data) {
  const choice = data?.choices?.[0];
  const message = choice?.message;

  if (Array.isArray(message?.images)) {
    for (const image of message.images) {
      const url = image?.image_url?.url || image?.image_url || image?.url;
      if (typeof url === "string" && url.trim()) {
        return url.trim();
      }
    }
  }

  if (Array.isArray(message?.content)) {
    for (const part of message.content) {
      const url = part?.image_url?.url || part?.image_url;
      if (typeof url === "string" && url.trim()) {
        return url.trim();
      }
    }
  }

  if (typeof message?.content === "string") {
    const raw = message.content.trim();
    if (/^(data:image\/|https?:\/\/)/i.test(raw)) {
      return raw;
    }
    const match = message.content.match(/\((data:image\/[^)]+|https?:\/\/[^)\s]+)\)/i);
    if (match) return match[1];
  }

  return null;
}

async function imageUrlToBuffer(imageUrl) {
  if (imageUrl.startsWith("data:")) {
    const match = imageUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      throw new Error("Invalid base64 data URL format from OpenRouter");
    }
    return {
      buffer: Buffer.from(match[2], "base64"),
      mimeType: match[1]
    };
  }

  const imageResponse = await fetch(imageUrl);
  if (!imageResponse.ok) {
    throw new Error(`Failed to download image: ${imageResponse.status}`);
  }

  const arrayBuffer = await imageResponse.arrayBuffer();
  const mimeType = imageResponse.headers.get("content-type") || "image/jpeg";
  return {
    buffer: Buffer.from(arrayBuffer),
    mimeType: mimeType.split(";")[0]
  };
}

function mimeTypeToExtension(mimeType) {
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "image/gif") return ".gif";
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") return ".jpg";
  return ".img";
}

async function getPixelWidth(filePath) {
  const { stdout } = await execFileAsync("sips", ["-g", "pixelWidth", filePath]);
  const match = stdout.match(/pixelWidth:\s*(\d+)/);
  if (!match) {
    throw new Error(`Unable to read image width from ${filePath}`);
  }
  return Number.parseInt(match[1], 10);
}

async function resizeWithSips(inputPath, outputPath, maxDimension) {
  await execFileAsync("sips", ["--resampleHeightWidthMax", String(maxDimension), inputPath, "--out", outputPath]);
}

async function convertToJpegWithQuality(inputPath, outputPath, quality) {
  await execFileAsync("sips", [
    "-s", "format", "jpeg",
    "-s", "formatOptions", String(quality),
    inputPath,
    "--out", outputPath
  ]);
}

function sanitizeAltText(text) {
  const compact = String(text || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!compact) return "";

  const firstSentence = compact.split(/[.!?。！？]/)[0].trim() || compact;
  let result;
  if (/\s/.test(firstSentence)) {
    result = firstSentence.split(/\s+/).slice(0, 20).join(" ");
  } else {
    result = firstSentence.slice(0, 80);
  }

  if (!result) return "";
  const normalized = result.charAt(0).toUpperCase() + result.slice(1);
  if (normalized.length <= 125) return normalized;
  return `${normalized.slice(0, 122).trim()}...`;
}

function generateReadableAlt(prompt, site, customAlt) {
  const preferred = sanitizeAltText(customAlt);
  if (preferred) return preferred;

  const fromPrompt = sanitizeAltText(prompt);
  if (fromPrompt) return fromPrompt;

  const fallback = sanitizeAltText(`${site} product image`);
  return fallback || "Product image";
}

async function optimizeImageForWeb(imageBuffer, mimeType, options) {
  if (process.platform !== "darwin") {
    throw new Error(`Image optimization requires macOS sips. Current platform: ${process.platform}`);
  }

  const tempDir = await mkdtemp(path.join(os.tmpdir(), "ai-image-wp-"));
  const inputPath = path.join(tempDir, `input${mimeTypeToExtension(mimeType)}`);
  const resizedPath = path.join(tempDir, "resized-source.jpg");
  const qualityPath = path.join(tempDir, "quality-output.jpg");

  try {
    await writeFile(inputPath, imageBuffer);

    const sourceWidth = await getPixelWidth(inputPath);
    let activeSourcePath = inputPath;
    let activeMaxDimension = sourceWidth;

    if (sourceWidth > options.maxWidth) {
      await resizeWithSips(inputPath, resizedPath, options.maxWidth);
      activeSourcePath = resizedPath;
      activeMaxDimension = options.maxWidth;
    }

    let quality = options.quality;
    await convertToJpegWithQuality(activeSourcePath, qualityPath, quality);
    let outputStats = await stat(qualityPath);

    while (outputStats.size > options.targetBytes && quality > options.minQuality) {
      quality = Math.max(options.minQuality, quality - 3);
      await convertToJpegWithQuality(activeSourcePath, qualityPath, quality);
      outputStats = await stat(qualityPath);
    }

    while (outputStats.size > options.targetBytes && activeMaxDimension > options.minWidth) {
      activeMaxDimension = Math.floor(activeMaxDimension * 0.9);
      if (activeMaxDimension < options.minWidth) {
        activeMaxDimension = options.minWidth;
      }
      await resizeWithSips(inputPath, resizedPath, activeMaxDimension);
      activeSourcePath = resizedPath;
      await convertToJpegWithQuality(activeSourcePath, qualityPath, quality);
      outputStats = await stat(qualityPath);
      if (activeMaxDimension <= options.minWidth) {
        break;
      }
    }

    const optimizedBuffer = await readFile(qualityPath);
    if (!optimizedBuffer.length) {
      throw new Error("Image optimization produced empty output");
    }

    return {
      buffer: optimizedBuffer,
      mimeType: "image/jpeg",
      bytesBefore: imageBuffer.length,
      bytesAfter: optimizedBuffer.length,
      quality,
      maxDimension: activeMaxDimension
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function generateImage(prompt, apiKey, model, imageConfig) {
  console.log(`🎨 Generating image with model: ${model}`);
  console.log(`   Prompt: ${prompt}`);

  const payload = {
    model,
    messages: [
      {
        role: "user",
        content: prompt
      }
    ],
    modalities: ["image", "text"]
  };
  if (imageConfig && Object.keys(imageConfig).length > 0) {
    payload.image_config = imageConfig;
  }

  const response = await fetch(`${OPENROUTER_API_BASE}/chat/completions`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "HTTP-Referer": "https://claude.ai",
      "X-Title": "ai-image-to-wordpress",
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`OpenRouter API error: ${response.status} - ${error}`);
  }

  const data = await response.json();
  const imageUrl = extractImageUrlFromResponse(data);
  if (!imageUrl) {
    throw new Error("No image returned from OpenRouter. Response: " + JSON.stringify(data, null, 2));
  }

  return imageUrlToBuffer(imageUrl);
}

async function uploadToWordPress(imageBuffer, filename, mimeType, altText, siteConfig) {
  const { url, user, password } = siteConfig;
  const auth = Buffer.from(`${user}:${password}`).toString("base64");

  console.log(`📤 Uploading to WordPress: ${url}`);

  const form = new FormData();
  form.append("file", new Blob([imageBuffer], { type: mimeType || "image/jpeg" }), filename);
  if (altText) form.append("alt_text", altText);
  form.append("title", filename.replace(/\.[^.]+$/, "").replace(/-/g, " "));

  const response = await fetch(`${url}/wp-json/wp/v2/media`, {
    method: "POST",
    headers: {
      "Authorization": `Basic ${auth}`
    },
    body: form
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`WordPress upload error: ${response.status} - ${error}`);
  }

  const data = await response.json();
  const mediaUrl = data?.source_url || data?.guid?.rendered || data?.link || null;
  if (!mediaUrl) {
    throw new Error("WordPress upload succeeded but media URL was missing in response");
  }
  return {
    id: data?.id || null,
    url: mediaUrl,
    altText: data?.alt_text || altText || ""
  };
}

function toSeoSlug(input) {
  const normalized = String(input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ");

  const tokens = normalized.match(/[a-z0-9]+/g) || [];
  return tokens.slice(0, 8).join("-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

function generateFilename(prompt, site, customFilename) {
  const timestamp = Date.now();
  const siteSlug = toSeoSlug(site) || "site";
  const source = customFilename ? String(customFilename).replace(/\.[^.]+$/, "") : prompt;
  const keywordSlug = toSeoSlug(source);
  const slug = [siteSlug, keywordSlug || "generated-image"].join("-");
  return `${slug}-${timestamp}.jpg`;
}

async function main() {
  const args = parseArgs();

  // Validate site
  const siteBase = SITES[args.site];
  if (!siteBase) {
    console.error(`Error: Unknown site "${args.site}"`);
    console.error("Available sites:", Object.keys(SITES).join(", "));
    process.exit(1);
  }
  const auth = getSiteAuth(args.site);
  if (!auth.user || !auth.password) {
    console.error(`Error: Missing WordPress credentials for site "${args.site}"`);
    console.error(`Set environment variables: AIWP_WP_USER_${auth.suffix} and AIWP_WP_PASSWORD_${auth.suffix}`);
    process.exit(1);
  }
  const siteConfig = {
    url: siteBase.url,
    user: auth.user,
    password: auth.password
  };

  // Generate SEO filename: {keywords}-{timestamp}.jpg
  const filename = generateFilename(args.prompt, args.site, args.filename);
  const altText = generateReadableAlt(args.prompt, args.site, args.alt);

  // Use API key
  const apiKey = args.apiKey || process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    console.error("Error: OpenRouter API key is required");
    console.error("Please set OPENROUTER_API_KEY environment variable or pass --api-key");
    console.error("\nGet your API key from: https://openrouter.ai/settings/keys");
    process.exit(1);
  }

  const model = args.model || DEFAULT_MODEL;
  let usage;
  let targetKb;
  let optimizationOptions;
  let imageConfig;
  try {
    const resolved = resolveUsageProfile(args.usage);
    usage = resolved.usage;
    const profile = resolved.profile;

    const maxWidth = parseIntOption(args["max-width"], profile.maxWidth || DEFAULT_MAX_WIDTH, "max-width", 960, 4096);
    const minWidth = parseIntOption(args["min-width"], profile.minWidth, "min-width", 900, 3000);
    targetKb = parseIntOption(args["target-kb"], profile.targetKb || DEFAULT_TARGET_KB, "target-kb", 80, 5000);
    const quality = parseIntOption(args.quality, profile.quality || DEFAULT_JPEG_QUALITY, "quality", 70, 100);
    const minQuality = parseIntOption(args["min-quality"], profile.minQuality || DEFAULT_MIN_JPEG_QUALITY, "min-quality", 60, 100);
    if (minWidth > maxWidth) {
      throw new Error(`--min-width (${minWidth}) cannot be greater than --max-width (${maxWidth})`);
    }

    const aspectRatio = normalizeAspectRatio(args["aspect-ratio"]);
    imageConfig = aspectRatio ? { aspect_ratio: aspectRatio } : null;

    optimizationOptions = {
      maxWidth,
      minWidth,
      targetBytes: targetKb * 1024,
      quality: Math.max(minQuality, quality),
      minQuality
    };
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  console.log("\n🖼️ AI Image to WordPress");
  console.log("========================\n");

  try {
    // Generate image
    const imageResult = await generateImage(args.prompt, apiKey, model, imageConfig);
    const optimizedImage = await optimizeImageForWeb(
      imageResult.buffer,
      imageResult.mimeType,
      optimizationOptions
    );
    const reductionRatio = optimizedImage.bytesBefore > 0
      ? ((1 - (optimizedImage.bytesAfter / optimizedImage.bytesBefore)) * 100).toFixed(1)
      : "0.0";

    console.log(`✅ Image generated (${formatBytes(optimizedImage.bytesBefore)} -> ${formatBytes(optimizedImage.bytesAfter)}, -${reductionRatio}%)`);
    console.log(`🧰 Optimization: usage=${usage}, final-max-dimension=${optimizedImage.maxDimension}px, max-width=${optimizationOptions.maxWidth}px, min-width=${optimizationOptions.minWidth}px, quality=${optimizedImage.quality}, target=${targetKb}KB`);
    if (optimizedImage.maxDimension < optimizationOptions.minWidth) {
      console.log(`⚠️ Source image is smaller than min-width profile (${optimizationOptions.minWidth}px); no upscaling applied.`);
    }
    console.log(`📝 SEO Filename: ${filename}\n`);
    console.log(`🏷️ Alt Text: ${altText}\n`);

    // Upload to WordPress
    const media = await uploadToWordPress(
      optimizedImage.buffer,
      filename,
      optimizedImage.mimeType,
      altText,
      siteConfig
    );

    console.log(`✅ Image uploaded successfully!`);
    if (media.id) {
      console.log(`🆔 Media ID: ${media.id}`);
    }
    console.log(`\n🖼️ WordPress Image URL: ${media.url}`);
    console.log(`🏷️ WordPress Alt Text: ${media.altText || altText}`);
    console.log(`📝 You can use this URL in your content`);
    console.log(`WORDPRESS_IMAGE_URL=${media.url}\n`);

  } catch (error) {
    console.error("\n❌ Error:", error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

main();
