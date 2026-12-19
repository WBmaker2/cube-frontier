import { handleRequest, addRoute } from './index';
import { echoRoute } from './echo';

addRoute(echoRoute);

export default { fetch: handleRequest };
