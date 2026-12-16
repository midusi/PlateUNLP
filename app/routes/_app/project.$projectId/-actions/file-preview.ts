import { createServerFn } from "@tanstack/react-start"
import sharp from "sharp"
import { z } from "zod"
import { log } from "~/lib/log"

const PREVIEW_WIDTH = 400

export const filePreview = createServerFn({ method: "POST" })
  .validator(z.instanceof(FormData))
  .handler(async ({ data }) => {
    const plate = data.get("plate")
    const projectId = data.get("projectId")
    if (!(plate instanceof File)) {
      log().warn("plate preview rejected", { reason: "missing file", projectId })
      return { success: false as const, error: "Missing file" }
    }

    try {
      const buffer = Buffer.from(await plate.arrayBuffer())

      const image = await sharp(buffer)
        .toColorspace("srgb")
        .resize({ width: PREVIEW_WIDTH, withoutEnlargement: true })
        .png()
        .toBuffer()

      return { success: true as const, image: image.toString("base64") }
    } catch (error) {
      log().warn("plate preview failed", { reason: "unreadable file", projectId, error })
      return { success: false as const, error: "The file could not be read" }
    }
  })