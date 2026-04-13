import { createRouter, createWebHashHistory } from 'vue-router';
import Home from './views/Home.vue';
import UndeployedList from './views/UndeployedList.vue';
import DeployedList from './views/DeployedList.vue';
import Settings from './views/Settings.vue';
import Scenes from './views/Scenes.vue';

const routes = [
  { path: '/', component: Home },
  { path: '/undeployed', component: UndeployedList },
  { path: '/deployed', component: DeployedList },
  { path: '/settings', component: Settings },
  { path: '/scenes', component: Scenes },
];

const router = createRouter({
  history: createWebHashHistory(),
  routes,
});

export default router;
