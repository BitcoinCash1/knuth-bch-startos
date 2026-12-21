import { sdk } from './sdk'
import { rootDir } from './utils'

export const mainMounts = sdk.Mounts.of().mountVolume({
  volume: sdk.volumes.main,
  subpath: null,
  mountpoint: rootDir,
  readonly: false,
})
