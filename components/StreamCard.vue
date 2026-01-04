<script setup lang="ts">
import type { StreamerInfo } from '@/types';
import iconBilibili from '@/assets/icons/bilibili.png';
import iconDouyu from '@/assets/icons/douyu.png';
import iconHuya from '@/assets/icons/huya.png';

const props = defineProps<{
  streamerInfo: StreamerInfo;
  variant?: 'pending' | 'deployed';
}>();

function getPlatformIcon(platform?: string): string | undefined {
  if (!platform) return undefined;
  switch (platform.toLowerCase()) {
    case 'bilibili':
      return iconBilibili;
    case 'douyu':
      return iconDouyu;
    case 'huya':
      return iconHuya;
    default:
      return undefined;
  }
}
</script>

<template>
  <div class="bg-card rounded-xl card-shadow p-3 flex items-center gap-3">
    <!-- Avatar + Platform Icon (Left) -->
    <div class="relative w-10 h-10 shrink-0">
      <!-- Avatar -->
      <div class="w-10 h-10 rounded-full bg-secondary overflow-hidden card-shadow">
        <img
          v-if="streamerInfo.avatar"
          :src="streamerInfo.avatar"
          class="w-full h-full object-cover"
        />
        <span v-else class="w-full h-full flex items-center justify-center text-xl">
          {{ variant === 'deployed' ? '📺' : '👾' }}
        </span>
      </div>
      <!-- Platform Badge (Bottom Right) -->
      <div
        v-if="getPlatformIcon(streamerInfo.platform)"
        class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-background border border-border flex items-center justify-center shadow-sm overflow-hidden"
      >
        <img :src="getPlatformIcon(streamerInfo.platform)" class="w-full h-full object-cover" />
      </div>
    </div>

    <!-- Info (Right) -->
    <div class="flex-1 min-w-0 flex flex-col justify-center">
      <!-- Name -->
      <div class="font-bold text-sm text-foreground truncate leading-tight">
        {{ streamerInfo.streamerName }}
      </div>
      <!-- Category -->
      <div class="text-xs text-muted-foreground truncate leading-tight mt-0.5">
        {{ streamerInfo.category || streamerInfo.platformLabel }}
      </div>
    </div>

    <!-- Actions -->
    <div v-if="$slots.actions" class="flex items-center gap-0.5">
      <slot name="actions"></slot>
    </div>
  </div>
</template>
