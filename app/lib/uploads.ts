import type { InferSelectModel } from "drizzle-orm"
import { eq } from "drizzle-orm"
import { err, ok, type Result } from "neverthrow"
import fs from "node:fs/promises"
import sharp, { type Sharp } from "sharp"
import { z } from "zod"
import { SUPPORTED_PLATE_MIMETYPES } from "~/consts"
import { db } from "~/db"
import type { plate, upload } from "~/db/schema"
import * as s from "~/db/schema"
import { env } from "~/env"

const MimeSchema = z.enum(SUPPORTED_PLATE_MIMETYPES)

type UploadedFile = {
  id: string
  mimeType: z.infer<typeof MimeSchema>
  width: number
  height: number
}


type PlateWithImage = InferSelectModel<typeof plate> & {
  image?: InferSelectModel<typeof upload>
}

export async function uploadFile(
  file: File,
  { rotate }: { rotate?: number } = {},
): Promise<Result<UploadedFile, Error>> {
  const arrayBuffer = await file.arrayBuffer()
  const mimeType = MimeSchema.safeParse(file.type)
  if (!mimeType.success) {
    return err(new Error("Invalid file type"))
  }
  const image = sharp(arrayBuffer).rotate(rotate ?? 0)

  try {
    const id = await db.transaction(async (tx) => {
      const [{ id }] = await tx
        .insert(s.upload)
        .values({ name: file.name, mimeType: mimeType.data })
        .returning({ id: s.upload.id })
      await fs.writeFile(`${env.UPLOADS_DIR}/${id}`, Buffer.from(arrayBuffer))
      return id
    })
    const metadata = await image.metadata()
    const swapDimensions = (rotate ?? 0) % 180 !== 0
    const width = swapDimensions ? metadata.height : metadata.width
    const height = swapDimensions ? metadata.width : metadata.height
    return ok({ id, mimeType: mimeType.data, width, height })
  } catch (error) {
    return err(
      new Error(`Failed to upload file: ${error instanceof Error ? error.message : String(error)}`),
    )
  }
}

export async function readUploadedFile(id: string): Promise<Buffer> {
  return await fs.readFile(`${env.UPLOADS_DIR}/${id}`)
}

export async function readEditedFile(plate: PlateWithImage): Promise<Buffer> {
  const imageId = plate.image?.id || plate.imageId;
  let i = sharp(await readUploadedFile(imageId)).rotate(plate.imageRotation || 0);
  if (plate.imageInverted) {
    i = i.negate({ alpha: false });
  }
  const buf = await i.toBuffer();
  return buf;
}

/**
 * Imagen de la placa tal como la ve el usuario (con su rotacion e inversion), sin perder
 * informacion: es una tuberia de `sharp` armada sobre el archivo original, que no codifica
 * nada hasta que quien la usa le agrega su paso final (`extract`, `png`, `raw`...). Es el
 * camino de todo lo que produce datos (extraccion y FITS).
 */
export function readPlateImage(plate: PlateWithImage): Sharp {
  const imageId = plate.image?.id || plate.imageId
  let image = sharp(`${env.UPLOADS_DIR}/${imageId}`).rotate(plate.imageRotation || 0)
  if (plate.imageInverted) {
    image = image.negate({ alpha: false })
  }
  return image
}

/**
 * La misma imagen para mostrarla o detectar sobre ella: sRGB de 8 bits. Tambien es una
 * tuberia sin ejecutar, asi que `sharp` reduce al leer y no arma la placa completa.
 */
export function readPlateImageForDisplay(plate: PlateWithImage): Sharp {
  return readPlateImage(plate).toColorspace("srgb")
}

/**
 * Un canal en gris como enteros de 16 bits sin signo (`Uint16Array` en bytes). Un original
 * de 16 bits conserva todos sus valores; uno de 8 bits conserva los suyos (0-255) sin
 * reescalar, porque `grey16` los multiplicaria por 257.
 */
export async function toGreyUint16Buffer(image: Sharp): Promise<Buffer> {
  const { depth } = await image.metadata()
  return image
    .toColorspace(depth === "ushort" ? "grey16" : "b-w")
    .extractChannel(0)
    .raw({ depth: "ushort" })
    .toBuffer()
}

export async function saveDebugImage(
  buf: Buffer,
  opts: { id?: string; mime?: string; subdir?: string; name?: string } = {},
): Promise<string> {
  const { id, mime, subdir, name } = opts
  const mimeToExt: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/tiff": "tif",
    "image/tif": "tif",
    "image/gif": "gif",
    "image/webp": "webp",
  }
  const ext = mime ? (mimeToExt[mime] ?? mime.split("/").pop() ?? "bin") : "png"
  const debugName =
    name ?? `debug-${id ?? "unknown"}-${Date.now()}.${ext}`
  const dir = subdir ? `${env.UPLOADS_DIR}/${subdir}` : env.UPLOADS_DIR
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(`${dir}/${debugName}`, buf)
  return subdir ? `${subdir}/${debugName}` : debugName
}

export async function deleteUploadedFile(id: string) {
  await db.transaction(async (tx) => {
    await tx.delete(s.upload).where(eq(s.upload.id, id))
    await fs.rm(`${env.UPLOADS_DIR}/${id}`)
  })
}
