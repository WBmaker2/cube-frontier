import { handleRequest, addRoute } from './index';
import { echoRoute } from './echo';
import { apiRoute } from './api';

addRoute(echoRoute);
addRoute(apiRoute);

export { WorldDO } from './world/WorldDO';
export { LobbyDO } from './lobby/LobbyDO';
export default { fetch: handleRequest };
