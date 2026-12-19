import { handleRequest, addRoute } from './index';
import { echoRoute } from './echo';
import { apiRoute } from './api';
import { adminRoute } from './admin/routes';

addRoute(echoRoute);
addRoute(apiRoute);
addRoute(adminRoute);

export { WorldDO } from './world/WorldDO';
export { LobbyDO } from './lobby/LobbyDO';
export default { fetch: handleRequest };
