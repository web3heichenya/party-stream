<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { ArrowLeft, Volume2, VolumeX, X, Trash2, StopCircle, PinOff } from 'lucide-vue-next';
import Layout from '@/components/ui/Layout.vue';
import StreamCard from '@/components/StreamCard.vue';
import { usePartyStream } from '@/composables/usePartyStream';

const { t } = useI18n();
const router = useRouter();
const { deployedWindows, handleToggleDeployedMute, handleCloseWindow, handleUnpin } =
  usePartyStream();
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
        {{ t('home.deployed') }}
      </div>
    </header>

    <!-- Content -->
    <div class="h-full w-full overflow-y-auto px-4 pb-5 pt-16 space-y-3">
      <!-- Empty State -->
      <div
        v-if="deployedWindows.length === 0"
        class="h-full flex flex-col items-center justify-center text-muted-foreground opacity-60 pb-10"
      >
        <StopCircle class="w-12 h-12 mb-2" />
        <span class="text-sm">{{ t('home.emptyDeployed') }}</span>
      </div>

      <!-- List -->
      <TransitionGroup name="list">
        <StreamCard
          v-for="win in deployedWindows"
          :key="win.id"
          :streamer-info="win.streamerInfo"
          variant="deployed"
        >
          <template #actions>
            <button
              class="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-secondary transition-colors"
              @click.stop="handleUnpin(win.id)"
              :title="t('actions.unpin')"
            >
              <PinOff class="w-3.5 h-3.5" />
            </button>
            <button
              class="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
              @click.stop="handleToggleDeployedMute(win.id)"
              :title="win.volume === 0 ? t('actions.unmute') : t('actions.mute')"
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
              :title="t('actions.close')"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </template>
        </StreamCard>
      </TransitionGroup>
    </div>
  </Layout>
</template>

<style scoped>
.list-enter-active,
.list-leave-active {
  transition: all 0.3s ease;
}
.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: translateX(20px);
}
</style>
