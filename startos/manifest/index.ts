import { setupManifest } from '@start9labs/start-sdk'
import { long, short } from './i18n'

export const manifest = setupManifest({
  id: 'knuth-bch',
  title: 'Knuth',
  license: 'MIT',
  packageRepo: 'https://github.com/Start9-Community/knuth-bch-startos',
  upstreamRepo: 'https://github.com/k-nuth/kth',
  marketingUrl: 'https://kth.cash',
  donationUrl: null,
  description: { short, long },
  volumes: ['main', 'public'],
  images: {
    knuth: {
      source: {
        dockerBuild: {
          buildArgs: { KTH_BUILD_JOBS: { env: 'KTH_BUILD_JOBS' } },
        },
      },
      arch: ['x86_64'],
      emulateMissing: true,
    },
  },
})
