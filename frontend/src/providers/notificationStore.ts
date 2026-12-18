import {
  createPlatformNotificationClients,
  NotificationClientStore,
} from '@designer-common/platform-notifications';
import { getCachedPlatformAccessToken, platformFetch } from './platformSession';
import { getGatewayUrl } from './runtimeConfig';

const gatewayUrl = getGatewayUrl();

export const earlyWarningNotificationStore = new NotificationClientStore({
  client: createPlatformNotificationClients(gatewayUrl, { fetch: platformFetch }).notifications,
  getToken: getCachedPlatformAccessToken,
  hubBaseUrl: gatewayUrl,
});
