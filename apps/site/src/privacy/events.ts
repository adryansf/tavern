import type { DownloadAsset } from '../release/classify'

/** Propriedades de `download_clicked`: só sistema, arquitetura, formato, versão e se o sistema foi detectado. */
export function downloadProps(asset: DownloadAsset, version: string, detected: boolean) {
  return { os: asset.os, arch: asset.arch, format: asset.format, version, detected }
}
