import { FITSExportButton, type FITSExportField } from "~/components/FITSExportButton"

interface CalibrationDownloadsProps {
  lampSpectrumIds: string[]
  scienceSpectrumId?: string
  fields: FITSExportField[]
  disabled: boolean
}

export function CalibrationDownloads({
  lampSpectrumIds,
  scienceSpectrumId,
  fields,
  disabled,
}: CalibrationDownloadsProps) {
  return (
    <div className="my-4 flex w-full flex-wrap justify-center gap-4">
      {lampSpectrumIds.map((lampId, index) => (
        <FITSExportButton
          key={lampId}
          href={`/spectrum/${lampId}/calibrated-fits`}
          disabled={disabled}
          variant="outline"
          fields={fields}
        >
          <span className="icon-[ph--lightbulb]" />
          {`Download lamp (${index + 1})`}
        </FITSExportButton>
      ))}
      {scienceSpectrumId && (
        <FITSExportButton
          href={`/spectrum/${scienceSpectrumId}/calibrated-fits`}
          disabled={disabled}
          fields={fields}
        >
          <span className="icon-[ph--planet]" />
          Download science
        </FITSExportButton>
      )}
    </div>
  )
}
