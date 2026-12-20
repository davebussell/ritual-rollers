// Keep the optional detector on the site's origin. Verify the model before serving it.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const root = 'public/riding-detector'
const vision = 'node_modules/@mediapipe/tasks-vision'
const model = 'efficientdet_lite0.tflite'
const url = `https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/${model}`
const sha = '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb'
const valid = data => createHash('sha256').update(data).digest('hex') === sha

try {
  mkdirSync(root, { recursive: true })
  const path = `${root}/${model}`
  if (!existsSync(path) || !valid(readFileSync(path))) {
    rmSync(path, { force: true })
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new Error(`Model download returned ${response.status}`)
    const data = Buffer.from(await response.arrayBuffer())
    if (!valid(data)) throw new Error('Unexpected model checksum')
    writeFileSync(path, data)
  }

  const { version } = JSON.parse(readFileSync(`${vision}/package.json`, 'utf8'))
  // The npm vision package declares Apache-2.0 but omits the text. TypeScript ships a complete copy.
  const license = readFileSync('node_modules/typescript/LICENSE.txt', 'utf8')
  writeFileSync(`${root}/NOTICE.txt`, `MediaPipe Tasks Vision ${version} (WebAssembly runtime and loaders)
Copyright The MediaPipe Authors
https://github.com/google-ai-edge/mediapipe

MediaPipe EfficientDet-Lite0, COCO int8 version 1, distributed unmodified
https://huggingface.co/litert-community/MediaPipe-ObjectDetector-EfficientDet-Lite0
${url}
SHA-256 ${sha}

Both assets are provided under the Apache License 2.0.

${license}`)
  // FilesetResolver selects the SIMD or non-SIMD loader for the current device.
  for (const variant of ['vision_wasm_internal', 'vision_wasm_nosimd_internal']) {
    for (const ext of ['js', 'wasm']) {
      const file = `${variant}.${ext}`
      copyFileSync(`${vision}/wasm/${file}`, `${root}/${file}`)
    }
  }
} catch (err) {
  console.warn('Riding detection unavailable. Photo submission still works.', err.message)
}
