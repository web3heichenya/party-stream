import { createApp } from 'vue';

import '@/assets/styles/globals.css';
import '@/assets/styles/popup.css';
import App from './App.vue';
import router from './router';
import i18n from './i18n';

const app = createApp(App);
app.use(router);
app.use(i18n);
app.mount('#app');
