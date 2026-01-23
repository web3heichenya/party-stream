<script setup lang="ts">
/**
 * AvatarGroup Component
 * Displays stacked avatars with overflow count
 */
import { computed } from 'vue';

interface Props {
  avatars: (string | undefined)[];
  max?: number;
  size?: 'sm' | 'md' | 'lg';
}

const props = withDefaults(defineProps<Props>(), {
  max: 3,
  size: 'md',
});

const sizeClasses = {
  sm: 'w-6 h-6 text-[10px]',
  md: 'w-8 h-8 text-xs',
  lg: 'w-10 h-10 text-sm',
};

const visibleAvatars = computed(() => props.avatars.slice(0, props.max));
const overflowCount = computed(() => Math.max(0, props.avatars.length - props.max));
</script>

<template>
  <div class="flex -space-x-2">
    <div
      v-for="(avatar, index) in visibleAvatars"
      :key="index"
      class="rounded-full border-2 border-white bg-muted flex items-center justify-center overflow-hidden"
      :class="sizeClasses[size]"
      :style="{ zIndex: visibleAvatars.length - index }"
    >
      <img v-if="avatar" :src="avatar" class="w-full h-full object-cover" alt="" />
      <span v-else class="text-muted-foreground">?</span>
    </div>
    <div
      v-if="overflowCount > 0"
      class="rounded-full border-2 border-white bg-primary text-primary-foreground flex items-center justify-center font-medium"
      :class="sizeClasses[size]"
    >
      +{{ overflowCount }}
    </div>
  </div>
</template>
