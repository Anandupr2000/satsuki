// Alias of /store/health so an uptime monitor can probe /api/health. A static route here wins over the Payload catch-all in (payload)/api.
export { GET } from '../../store/health/route'
