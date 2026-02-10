<script setup lang="ts">
import { onMounted, computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { usePartyStream } from '@/composables/usePartyStream';
import { getPlatformIcon } from '@/lib/utils';
import { PIP_WINDOW } from '@/lib/constants';
import Layout from '@/components/ui/Layout.vue';
import StreamCard from '@/components/StreamCard.vue';
import {
  Settings,
  AlignJustify,
  Trash2,
  Volume2,
  VolumeX,
  X,
  PinOff,
  Unlink,
  Pin,
  Package,
  Save,
} from 'lucide-vue-next';

const { t } = useI18n();
const router = useRouter();
const {
  init,
  platformStatus,
  pendingCaptures,
  deployedWindows,
  currentTabId,
  handleSelectRegion,
  handleDeploy,
  handleRemovePending,
  handleRemoveAllPending,
  handleToggleDeployedMute,
  handleTogglePendingMute,
  handleCloseWindow,
  handleUnpin,
  handleToggleAllDeployedMute, // Updated
  handleToggleAllPendingMute, // Updated
  handleClearAll,
  allDeployedMuted, // Updated
  allPendingMuted, // Updated
  handleDeployAll,
  handleUnpinAll,
  handleSaveScene,
} = usePartyStream();

onMounted(() => {
  init();
});

// Display limits (max 3)
const recentPending = computed(() => pendingCaptures.value.slice(0, 3));
const recentDeployed = computed(() => deployedWindows.value.slice(0, 3));

// Scroll detection
const isScrolled = ref(false);
const handleScroll = (e: Event) => {
  const target = e.target as HTMLElement;
  isScrolled.value = target.scrollTop > 10;
};
</script>

<template>
  <Layout class="h-full relative overflow-hidden bg-background">
    <!-- ===== HEADER (Fixed & Frosted) ===== -->
    <header
      class="absolute top-0 left-0 right-0 z-50 px-5 py-3 flex items-center justify-between border-b"
      :class="isScrolled ? 'bg-background border-border' : 'bg-transparent border-transparent'"
    >
      <!-- Logo + Name -->
      <div class="flex items-center gap-3">
        <img src="/logo.png" alt="PartyStream" class="w-8 h-8 rounded-full shadow-sm" />
        <h1 class="text-lg font-bold text-foreground drop-shadow-sm">{{ t('app.title') }}</h1>
      </div>

      <!-- Right: Status + Settings -->
      <div class="flex items-center gap-2">
        <!-- Status Circle -->
        <div
          class="w-9 h-9 rounded-full glass-panel card-shadow flex items-center justify-center relative group"
          :title="platformStatus.isActive ? 'Supported Platform' : 'No supported platform detected'"
        >
          <!-- Active: Platform Logo -->
          <img
            v-if="platformStatus.isActive && getPlatformIcon(platformStatus.platform)"
            :src="getPlatformIcon(platformStatus.platform)"
            class="w-5 h-5 object-contain"
          />
          <!-- Active: Fallback (check) if no icon -->
          <span v-else-if="platformStatus.isActive" class="text-green-500 text-lg">✓</span>

          <!-- Inactive: Unlink Icon -->
          <Unlink v-else class="w-4 h-4 text-muted-foreground" />

          <!-- Indicator Dot -->
          <span
            class="absolute top-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white"
            :class="platformStatus.isActive ? 'bg-green-500' : 'bg-red-400'"
          ></span>
        </div>

        <!-- Scenes Button -->
        <button
          class="w-9 h-9 rounded-full glass-panel card-shadow flex items-center justify-center text-muted-foreground hover:text-primary transition-colors"
          :title="t('scenes.title')"
          @click="router.push('/scenes')"
        >
          <Package class="w-4 h-4" />
        </button>

        <!-- Settings Button -->
        <button
          class="w-9 h-9 rounded-full glass-panel card-shadow flex items-center justify-center text-muted-foreground hover:text-primary transition-colors"
          @click="router.push('/settings')"
        >
          <Settings class="w-4 h-4" />
        </button>
      </div>
    </header>

    <!-- ===== SCROLLABLE CONTENT ===== -->
    <div class="h-full w-full overflow-y-auto px-5 pb-5 pt-18 space-y-6" @scroll="handleScroll">
      <!-- 1. SELECT STREAM AREA (Illustration Only) -->
      <div
        class="flex flex-col items-center justify-center group relative transition-opacity duration-300"
        :class="platformStatus.isActive ? 'cursor-pointer' : 'cursor-not-allowed opacity-80'"
        @click="platformStatus.isActive && handleSelectRegion()"
      >
        <div class="relative transition-transform duration-300 group-hover:scale-105">
          <!-- Illustration with Glow/Smoke Effect -->
          <img
            src="@/assets/images/select-stream.png"
            alt="Select Stream Area"
            class="w-52 h-auto object-contain transition-all duration-300"
            :class="{ 'animate-pulse-glow': platformStatus.isActive }"
          />
        </div>
      </div>

      <!-- 2. PENDING LIST (Always visible) -->
      <section>
        <!-- Section Header -->
        <div class="flex items-center justify-between mb-2 px-1">
          <span class="text-xs font-bold text-muted-foreground uppercase tracking-wider">
            {{ t('home.pending') }} ({{ pendingCaptures.length }})
          </span>
          <div class="flex items-center gap-1">
            <button
              class="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white hover:shadow-sm text-muted-foreground hover:text-primary transition-all"
              @click="router.push('/undeployed')"
            >
              <AlignJustify class="w-4 h-4" />
            </button>
            <button
              class="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white hover:shadow-sm text-muted-foreground hover:text-primary transition-all"
              title="Deploy All"
              @click="handleDeployAll"
            >
              <Pin class="w-4 h-4" />
            </button>
            <button
              class="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white hover:shadow-sm text-muted-foreground hover:text-primary transition-all"
              @click="handleToggleAllPendingMute"
            >
              <component
                :is="allPendingMuted ? VolumeX : Volume2"
                class="w-4 h-4"
                :class="allPendingMuted ? 'text-destructive' : 'text-muted-foreground'"
              />
            </button>
            <button
              class="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white hover:shadow-sm text-muted-foreground hover:text-destructive transition-all"
              @click="handleRemoveAllPending"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>
        </div>

        <!-- Pending Items -->
        <div class="space-y-3">
          <StreamCard
            v-for="item in recentPending"
            :key="item.id"
            :streamer-info="item.streamerInfo"
            variant="pending"
          >
            <template #actions>
              <button
                class="w-7 h-7 rounded-md flex items-center justify-center transition-colors"
                :class="
                  item.sourceTabId === currentTabId
                    ? 'text-muted-foreground/40 cursor-not-allowed'
                    : 'text-muted-foreground hover:text-primary hover:bg-secondary'
                "
                :disabled="item.sourceTabId === currentTabId"
                :title="
                  item.sourceTabId === currentTabId
                    ? t('home.cannotDeployToSource')
                    : t('actions.deploy')
                "
                @click.stop="item.sourceTabId !== currentTabId && handleDeploy(item.id)"
              >
                <Pin class="w-3.5 h-3.5" />
              </button>
              <button
                class="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
                @click.stop="handleTogglePendingMute(item.sourceTabId)"
              >
                <component
                  :is="(item.tabMuted ?? false) ? VolumeX : Volume2"
                  class="w-3.5 h-3.5"
                  :class="(item.tabMuted ?? false) ? 'text-destructive' : ''"
                />
              </button>
              <button
                class="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-secondary transition-colors"
                @click.stop="handleRemovePending(item.id)"
              >
                <X class="w-3.5 h-3.5" />
              </button>
            </template>
          </StreamCard>

          <!-- Empty State (Text Only) -->
          <div v-if="pendingCaptures.length === 0" class="py-6 text-center">
            <p class="text-xs text-muted-foreground">{{ t('home.emptyPending') }}</p>
          </div>
        </div>
      </section>

      <!-- 3. DEPLOYED LIST (Always visible) -->
      <section>
        <!-- Section Header -->
        <div class="flex items-center justify-between mb-2 px-1">
          <span class="text-xs font-bold text-muted-foreground uppercase tracking-wider">
            {{ t('home.deployed') }} ({{ deployedWindows.length }}/{{ PIP_WINDOW.MAX_WINDOWS }})
          </span>
          <div class="flex items-center gap-1">
            <button
              class="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white hover:shadow-sm text-muted-foreground hover:text-primary transition-all"
              @click="router.push('/deployed')"
            >
              <AlignJustify class="w-4 h-4" />
            </button>
            <button
              class="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white hover:shadow-sm text-muted-foreground hover:text-primary transition-all"
              title="Unpin All"
              @click="handleUnpinAll"
            >
              <PinOff class="w-4 h-4" />
            </button>
            <button
              class="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white hover:shadow-sm text-muted-foreground hover:text-primary transition-all"
              :title="t('scenes.save')"
              @click="handleSaveScene"
            >
              <Save class="w-4 h-4" />
            </button>
            <button
              class="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white hover:shadow-sm text-muted-foreground hover:text-primary transition-all"
              @click="handleToggleAllDeployedMute"
            >
              <component
                :is="allDeployedMuted ? VolumeX : Volume2"
                class="w-4 h-4"
                :class="allDeployedMuted ? 'text-destructive' : 'text-muted-foreground'"
              />
            </button>
            <button
              class="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white hover:shadow-sm text-muted-foreground hover:text-destructive transition-all"
              @click="handleClearAll"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>
        </div>

        <!-- Deployed Items -->
        <div class="space-y-3">
          <StreamCard
            v-for="win in recentDeployed"
            :key="win.id"
            :streamer-info="win.streamerInfo"
            variant="deployed"
          >
            <template #actions>
              <button
                class="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-secondary transition-colors"
                @click.stop="handleUnpin(win.id)"
              >
                <PinOff class="w-3.5 h-3.5" />
              </button>
              <button
                class="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
                @click.stop="handleToggleDeployedMute(win.id)"
              >
                <component
                  :is="win.volume === 0 ? VolumeX : Volume2"
                  class="w-3.5 h-3.5"
                  :class="win.volume === 0 ? 'text-destructive' : ''"
                />
              </button>
              <button
                class="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-secondary transition-colors"
                @click.stop="handleCloseWindow(win.id)"
              >
                <X class="w-3.5 h-3.5" />
              </button>
            </template>
          </StreamCard>

          <!-- Empty State (Text Only) -->
          <div v-if="deployedWindows.length === 0" class="py-6 text-center">
            <p class="text-xs text-muted-foreground">{{ t('home.emptyDeployed') }}</p>
          </div>
        </div>
      </section>
    </div>
  </Layout>
</template>

<style scoped>
/* Hide scrollbar */
.overflow-y-auto::-webkit-scrollbar {
  display: none;
}
.overflow-y-auto {
  -ms-overflow-style: none;
  scrollbar-width: none;
}

/* Custom Animation for "Smoke/Glow" Effect */
@keyframes pulse-glow {
  0%,
  100% {
    filter: drop-shadow(0 0 8px rgba(168, 85, 247, 0.45));
  }
  50% {
    filter: drop-shadow(0 0 20px rgba(168, 85, 247, 0.7))
      drop-shadow(0 0 8px rgba(192, 132, 252, 0.5));
  }
}

.animate-pulse-glow {
  animation: pulse-glow 2s infinite ease-in-out !important;
}
</style>
