import { USE_MOCKS } from '../env'
import { mockApi } from '../mocks/api'
import type { Api } from './contract'
import { adminApi } from './admin'
import { attendanceApi } from './attendance'
import { classesApi } from './classes'
import { familiesApi } from './families'
import { gradesApi } from './grades'
import { managementApi } from './management'
import { onlineApi } from './online'
import { paymentsApi } from './payments'
import { requestsApi } from './requests'
import { schoolLifeApi } from './schoolLife'
import { sessionApi } from './session'
import { vieEleveApi } from './vieEleve'
import { effectifsApi } from './effectifs'
import { inscriptionsApi } from './inscriptions'

const supabaseApi: Api = {
  ...sessionApi, ...classesApi, ...attendanceApi, ...gradesApi,
  ...familiesApi, ...paymentsApi, ...requestsApi, ...adminApi, ...managementApi, ...onlineApi, ...schoolLifeApi, ...vieEleveApi, ...effectifsApi, ...inscriptionsApi,
}

export const api: Api = USE_MOCKS ? mockApi : supabaseApi
export type { Api } from './contract'
export { ApiError } from './client'
