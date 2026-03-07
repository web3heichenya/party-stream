<script setup lang="ts">
import { ref, watch, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { ArrowLeft, Monitor, Moon, Sun, Video } from 'lucide-vue-next';
import Layout from '@/components/ui/Layout.vue';
import {
  DEFAULT_VIDEO_QUICK_ACTIONS_ENABLED,
  VIDEO_QUICK_ACTIONS_STORAGE_KEY,
} from '@/lib/settings';
import { PLATFORM_LABELS } from '@/lib/platforms';
import { getPlatformIcon } from '@/lib/utils';

const { t, locale } = useI18n();
const router = useRouter();

const themes = ['system', 'light', 'dark'] as const;
const languages = ['en', 'zh', 'ja', 'ko'] as const;

// Preset bitrates
const qualities = [
  { value: 2_000_000, labelKey: 'low' },
  { value: 5_000_000, labelKey: 'standard' },
  { value: 10_000_000, labelKey: 'high' },
  { value: 20_000_000, labelKey: 'ultra' },
] as const;

const version = browser.runtime.getManifest().version;

const currentTheme = ref<string>(localStorage.getItem('theme') || 'system');
const currentLang = ref<string>(localStorage.getItem('lang') || locale.value);
const currentQuality = ref<number>(20_000_000); // Default Ultra
const quickActionsEnabled = ref<boolean>(DEFAULT_VIDEO_QUICK_ACTIONS_ENABLED);

// Theme Logic
function applyTheme(theme: string) {
  const isDark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', isDark);
}

watch(currentTheme, (val) => {
  localStorage.setItem('theme', val);
  applyTheme(val);
});

// Language Logic
watch(currentLang, (val) => {
  localStorage.setItem('lang', val);
  locale.value = val;
});

function setLang(lang: string) {
  currentLang.value = lang;
}

function setTheme(theme: string) {
  currentTheme.value = theme;
}

// Quality Logic (Async Storage)
function setQuality(bitrate: number) {
  currentQuality.value = bitrate;
  browser.storage.local.set({ videoBitrate: bitrate }).catch((err) => {
    console.error('Failed to save quality settings:', err);
  });
}

watch(quickActionsEnabled, (val) => {
  browser.storage.local.set({ [VIDEO_QUICK_ACTIONS_STORAGE_KEY]: val }).catch((err) => {
    console.error('Failed to save quick action settings:', err);
  });
});

onMounted(async () => {
  // Sync state
  if (localStorage.getItem('lang')) {
    currentLang.value = localStorage.getItem('lang')!;
    locale.value = currentLang.value; // Force apply
  }
  applyTheme(currentTheme.value);

  // Load Quality
  try {
    const result = await browser.storage.local.get([
      'videoBitrate',
      VIDEO_QUICK_ACTIONS_STORAGE_KEY,
    ]);
    if (result.videoBitrate && typeof result.videoBitrate === 'number') {
      currentQuality.value = result.videoBitrate;
    }
    const quickActionsValue = result[VIDEO_QUICK_ACTIONS_STORAGE_KEY];
    quickActionsEnabled.value =
      typeof quickActionsValue === 'boolean'
        ? quickActionsValue
        : DEFAULT_VIDEO_QUICK_ACTIONS_ENABLED;
  } catch (e) {
    console.warn('Failed to load quality settings', e);
  }
});
</script>

<template>
  <Layout class="h-full relative overflow-hidden bg-background">
    <!-- Header -->
    <header
      class="absolute top-0 left-0 right-0 z-50 px-4 py-3 flex items-center justify-between border-b bg-background/80 backdrop-blur-md border-border"
    >
      <!-- Left: Back -->
      <button
        class="w-8 h-8 flex items-center justify-center rounded-full glass-panel card-shadow text-muted-foreground hover:text-primary transition-all"
        @click="router.back()"
      >
        <ArrowLeft class="w-4 h-4" />
      </button>

      <!-- Center: Title -->
      <div
        class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-base font-bold text-foreground"
      >
        {{ t('settings.title') }}
      </div>

      <!-- Right Spacer to balance layout -->
      <div class="w-8"></div>
    </header>

    <!-- Content -->
    <div class="h-full w-full overflow-y-auto px-5 pb-24 pt-16 space-y-6">
      <!-- Theme Settings -->
      <section>
        <h2 class="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-4 ml-1">
          {{ t('settings.theme') }}
        </h2>
        <div class="bg-secondary/50 p-1.5 rounded-xl border border-white/5">
          <div class="grid grid-cols-3 gap-1">
            <button
              v-for="theme in themes"
              :key="theme"
              @click="setTheme(theme)"
              class="flex flex-col items-center justify-center py-3 px-2 rounded-lg text-xs font-medium transition-all duration-300 gap-2"
              :class="
                currentTheme === theme
                  ? 'bg-background card-shadow text-primary font-bold scale-100 ring-1 ring-black/5 dark:ring-white/10'
                  : 'text-muted-foreground hover:bg-background/50 hover:text-foreground scale-95 hover:scale-100'
              "
            >
              <div
                class="w-8 h-8 rounded-full flex items-center justify-center transition-colors"
                :class="currentTheme === theme ? 'bg-primary/10' : 'bg-transparent'"
              >
                <Monitor v-if="theme === 'system'" class="w-4 h-4" />
                <Sun v-if="theme === 'light'" class="w-4 h-4" />
                <Moon v-if="theme === 'dark'" class="w-4 h-4" />
              </div>
              {{ t(`settings.themes.${theme}`) }}
            </button>
          </div>
        </div>
      </section>

      <!-- Language Settings -->
      <section>
        <h2 class="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-4 ml-1">
          {{ t('settings.language') }}
        </h2>
        <div class="bg-secondary/50 p-1.5 rounded-xl border border-white/5">
          <div class="grid grid-cols-2 gap-1">
            <button
              v-for="lang in languages"
              :key="lang"
              @click="setLang(lang === 'zh' ? 'zh-CN' : lang)"
              class="flex items-center justify-center py-4 rounded-lg text-sm font-medium transition-all duration-300"
              :class="
                currentLang === (lang === 'zh' ? 'zh-CN' : lang)
                  ? 'bg-background card-shadow text-primary font-bold ring-1 ring-black/5 dark:ring-white/10'
                  : 'text-muted-foreground hover:bg-background/50 hover:text-foreground'
              "
            >
              <span class="text-lg mr-2" v-if="lang === 'en'">🇺🇸</span>
              <span class="text-lg mr-2" v-else-if="lang === 'zh'">🇨🇳</span>
              <span class="text-lg mr-2" v-else-if="lang === 'ja'">🇯🇵</span>
              <span class="text-lg mr-2" v-else-if="lang === 'ko'">🇰🇷</span>
              {{ t(`settings.languages.${lang}`) }}
            </button>
          </div>
        </div>
      </section>

      <!-- Quality Settings -->
      <section>
        <h2 class="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-4 ml-1">
          {{ t('settings.quality') }}
        </h2>
        <div class="bg-secondary/50 p-1.5 rounded-xl border border-white/5">
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="q in qualities"
              :key="q.value"
              @click="setQuality(q.value)"
              class="flex flex-col items-center justify-center py-3 px-2 rounded-lg text-xs font-medium transition-all duration-300 gap-1"
              :class="
                currentQuality === q.value
                  ? 'bg-background card-shadow text-primary font-bold ring-1 ring-black/5 dark:ring-white/10'
                  : 'text-muted-foreground hover:bg-background/50 hover:text-foreground'
              "
            >
              <span class="text-xs opacity-70">{{ t(`settings.qualities.${q.labelKey}`) }}</span>
            </button>
          </div>
        </div>
      </section>

      <section>
        <h2 class="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-4 ml-1">
          {{ t('settings.quickActions') }}
        </h2>
        <button
          class="w-full flex items-center justify-between gap-4 rounded-xl border border-white/5 bg-secondary/50 px-4 py-4 text-left transition-colors hover:bg-secondary/70"
          @click="quickActionsEnabled = !quickActionsEnabled"
        >
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-full bg-background/80 flex items-center justify-center">
              <Video class="w-4 h-4 text-primary" />
            </div>
            <div class="min-w-0">
              <div class="text-sm font-semibold text-foreground">
                {{ t('settings.quickActions') }}
              </div>
              <div class="text-xs text-muted-foreground mt-1">
                {{ t('settings.quickActionsDesc') }}
              </div>
            </div>
          </div>
          <div
            class="relative h-6 w-11 rounded-full transition-colors"
            :class="quickActionsEnabled ? 'bg-primary' : 'bg-border'"
          >
            <span
              class="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform"
              :class="quickActionsEnabled ? 'translate-x-5' : 'translate-x-0.5'"
            ></span>
          </div>
        </button>
      </section>
    </div>

    <!-- Fixed Footer -->
    <div
      class="absolute bottom-0 left-0 right-0 z-50 pt-2 pb-1 bg-background/80 backdrop-blur-md border-t border-border/50"
    >
      <!-- Version Footer -->
      <div class="text-center">
        <div class="text-[10px] theme-transition font-mono text-muted-foreground/60">
          v{{ version }}
        </div>

        <!-- Platform Support Marquee -->
        <div
          class="mt-1 w-full overflow-hidden relative opacity-60 hover:opacity-100 transition-opacity"
        >
          <!-- Gradient Masks -->
          <div
            class="absolute left-0 top-0 bottom-0 w-8 z-10 bg-linear-to-r from-background to-transparent pointer-events-none"
          ></div>
          <div
            class="absolute right-0 top-0 bottom-0 w-8 z-10 bg-linear-to-l from-background to-transparent pointer-events-none"
          ></div>

          <div class="marquee-container flex items-center whitespace-nowrap py-1">
            <!-- Duplicate content for seamless loop -->
            <div class="marquee-content flex gap-4 items-center pr-4">
              <div
                v-for="([id, label], index) in Object.entries(PLATFORM_LABELS)"
                :key="id"
                class="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground"
              >
                <img :src="getPlatformIcon(id)" class="w-3 h-3 object-contain opacity-80" alt="" />
                <span>{{ label }}</span>
                <span class="mx-1 opacity-50">・</span>
              </div>
            </div>
            <div class="marquee-content flex gap-4 items-center pr-4">
              <div
                v-for="([id, label], index) in Object.entries(PLATFORM_LABELS)"
                :key="`${id}-dup`"
                class="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground"
              >
                <img :src="getPlatformIcon(id)" class="w-3 h-3 object-contain opacity-80" alt="" />
                <span>{{ label }}</span>
                <span class="mx-1 opacity-50">・</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Layout>
</template>
