import type { ErrorObject } from 'ajv'
import type { CatalogEvent, Pack, Role } from './dialogue.ts'

export const catalog: { version: number; roles: Role[]; events: CatalogEvent[] }
export const defaults: Record<Role, Pack>
declare const validate: ((input: unknown) => boolean) & { errors?: ErrorObject[] | null }
export default validate
