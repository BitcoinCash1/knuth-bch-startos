import { sdk } from './sdk'
import { storeJson } from './fileModels/store.json'
import { i2pdDescription, torDescription } from './manifest/i18n'

const tor = sdk.Dependency.optional('tor', {
  description: torDescription,
  metadata: {
    title: 'Tor',
    icon: 'https://raw.githubusercontent.com/Start9Labs/tor-startos/65faea17febc739d910e8c26ff4e61f6333487a8/icon.svg',
  },
  versionRange: '>=0.4.9.11:4',
  kind: 'running',
  healthChecks: [],
  enabled: async ({ effects }) =>
    (await storeJson.read((store) => store.torEnabled).const(effects)) ?? false,
})

const i2pd = sdk.Dependency.optional('i2pd', {
  description: i2pdDescription,
  metadata: {
    title: 'I2Pd',
    icon: 'https://raw.githubusercontent.com/Start9Labs/i2pd-startos/0b73d6488540a934e4eb75b78d14486f5a8b43f2/icon.svg',
  },
  versionRange: '>=3.0.0:4',
  kind: 'running',
  healthChecks: [],
  enabled: async ({ effects }) =>
    (await storeJson.read((store) => store.i2pEnabled).const(effects)) ?? false,
})

export const dependencies = sdk.Dependencies.of()
  .addDependency(tor)
  .addDependency(i2pd)
