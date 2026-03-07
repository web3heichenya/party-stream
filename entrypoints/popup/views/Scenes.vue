<script setup lang="ts">
/**
 * Scenes Management Page
 */
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import Layout from '@/components/ui/Layout.vue';
import AvatarGroup from '@/components/AvatarGroup.vue';
import type { Scene } from '@/types/scene';
import { encodeScene, decodeScene } from '@/services/scene-manager';
import { ArrowLeft, Play, Share2, Trash2, Download } from 'lucide-vue-next';

const { t } = useI18n();
const router = useRouter();

const scenes = ref<Scene[]>([]);
const isLoading = ref(true);
const showImportDialog = ref(false);
const importData = ref('');

// Load scenes
async function loadScenes() {
  try {
    const response = await browser.runtime.sendMessage({ type: 'GET_SCENES' });
    scenes.value = response?.scenes || [];
  } catch (e) {
    console.error('[Scenes] Failed to load scenes:', e);
  } finally {
    isLoading.value = false;
  }
}

onMounted(() => {
  loadScenes();
});

// Get avatars for a scene (always return up to 3 items for display)
function getSceneAvatars(scene: Scene): (string | undefined)[] {
  const allAvatars: (string | undefined)[] = [];
  // First add source streams avatars
  scene.sourceStreams.forEach((s) => {
    allAvatars.push(s.avatar || undefined);
  });
  // Add target stream avatar if exists and not already included
  if (scene.targetStream?.avatar) {
    allAvatars.push(scene.targetStream.avatar);
  } else {
    allAvatars.push(undefined);
  }
  // Return first 3 (max slot for display)
  return allAvatars.slice(0, 3);
}

// Get stream count
function getStreamCount(scene: Scene): number {
  return 1 + scene.sourceStreams.length;
}

// Apply scene
async function handleApply(scene: Scene) {
  try {
    await browser.runtime.sendMessage({
      type: 'APPLY_SCENE',
      payload: { scene },
    });
    window.close();
  } catch (e) {
    console.error('[Scenes] Failed to apply scene:', e);
  }
}

// Share scene
async function handleShare(scene: Scene) {
  try {
    const encoded = encodeScene(scene);
    const url = `party-stream://scene?data=${encodeURIComponent(encoded)}`;
    await navigator.clipboard.writeText(url);
    alert(t('scenes.linkCopied') || '分享链接已复制！');
  } catch (e) {
    console.error('[Scenes] Failed to copy:', e);
    // Fallback to prompt
    const encoded = encodeScene(scene);
    const url = `party-stream://scene?data=${encodeURIComponent(encoded)}`;
    prompt(t('scenes.sharePrompt') || '请复制以下链接分享：', url);
  }
}

// Delete scene
async function handleDelete(scene: Scene) {
  if (!confirm(t('scenes.confirmDelete') || `Delete "${scene.name}"?`)) return;
  try {
    await browser.runtime.sendMessage({
      type: 'DELETE_SCENE',
      payload: { sceneId: scene.id },
    });
    await loadScenes();
  } catch (e) {
    console.error('[Scenes] Failed to delete scene:', e);
  }
}

// Import scene
async function handleImport() {
  if (!importData.value.trim()) return;
  try {
    let data = importData.value.trim();

    // If it's a full URL, extract the data parameter
    if (data.startsWith('party-stream://') || data.includes('?data=')) {
      const match = data.match(/[?&]data=([^&]+)/);
      if (match) {
        data = decodeURIComponent(match[1]);
      }
    }

    // Decode the scene data
    const scene = decodeScene(data);

    if (scene) {
      await browser.runtime.sendMessage({
        type: 'SAVE_SCENE',
        payload: { scene },
      });
      await loadScenes();
      showImportDialog.value = false;
      importData.value = '';
    } else {
      alert(t('scenes.invalidData') || 'Invalid scene data');
    }
  } catch (e) {
    console.error('[Scenes] Import error:', e);
    alert(t('scenes.invalidData') || 'Invalid scene data');
  }
}
</script>

<template>
  <Layout class="h-full relative overflow-hidden bg-background">
    <!-- Header -->
    <header
      class="absolute top-0 left-0 right-0 z-50 px-4 py-3 flex items-center justify-between border-b bg-background/80 backdrop-blur-md border-border"
    >
      <button
        class="w-8 h-8 flex items-center justify-center rounded-full glass-panel card-shadow text-muted-foreground hover:text-primary transition-all"
        @click="router.push('/')"
      >
        <ArrowLeft class="w-4 h-4" />
      </button>

      <div
        class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-base font-bold text-foreground"
      >
        {{ t('scenes.title') || '场景管理' }}
      </div>

      <div class="w-8"></div>
    </header>

    <!-- Scrollable Content -->
    <div class="h-full w-full overflow-y-auto px-4 pb-20 pt-16">
      <!-- Loading -->
      <div v-if="isLoading" class="py-12 text-center text-muted-foreground">Loading...</div>

      <!-- Empty State -->
      <div v-else-if="scenes.length === 0" class="py-12 text-center">
        <p class="text-sm text-muted-foreground">{{ t('scenes.empty') || '暂无保存的场景' }}</p>
      </div>

      <!-- Scene List -->
      <div v-else class="space-y-3 py-2">
        <div
          v-for="scene in scenes"
          :key="scene.id"
          class="p-3 rounded-xl bg-card border border-border shadow-sm"
        >
          <div class="flex items-center gap-3">
            <!-- Avatar Group -->
            <AvatarGroup :avatars="getSceneAvatars(scene)" :max="3" size="sm" />

            <!-- Info -->
            <div class="flex-1 min-w-0">
              <div class="font-medium text-sm text-foreground truncate">{{ scene.name }}</div>
              <div class="text-xs text-muted-foreground">
                {{ getStreamCount(scene) }} {{ t('scenes.streams') || '个直播间' }}
              </div>
            </div>

            <!-- Actions -->
            <div class="flex items-center gap-1">
              <button
                class="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-secondary transition-colors"
                :title="t('scenes.apply') || '应用'"
                @click="handleApply(scene)"
              >
                <Play class="w-3.5 h-3.5" />
              </button>
              <button
                class="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-secondary transition-colors"
                :title="t('scenes.share') || '分享'"
                @click="handleShare(scene)"
              >
                <Share2 class="w-3.5 h-3.5" />
              </button>
              <button
                class="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-secondary transition-colors"
                :title="t('scenes.delete') || '删除'"
                @click="handleDelete(scene)"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Fixed Bottom: Import Button -->
    <div class="absolute bottom-0 left-0 right-0 p-4 bg-background border-t border-border">
      <button
        class="w-full py-2.5 rounded-lg bg-secondary text-secondary-foreground font-medium flex items-center justify-center gap-2 hover:bg-secondary/80 transition-colors"
        @click="showImportDialog = true"
      >
        <Download class="w-4 h-4" />
        {{ t('scenes.import') || '导入场景' }}
      </button>
    </div>

    <!-- Import Dialog -->
    <div
      v-if="showImportDialog"
      class="fixed inset-0 z-100 flex items-center justify-center bg-black/50"
      @click.self="showImportDialog = false"
    >
      <div class="bg-card rounded-xl p-4 w-[280px] shadow-xl">
        <h3 class="font-semibold text-foreground mb-3">
          {{ t('scenes.importTitle') || '导入场景' }}
        </h3>
        <textarea
          v-model="importData"
          class="w-full h-24 p-2 rounded-lg border border-border bg-background text-sm text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary"
          :placeholder="t('scenes.importPlaceholder') || '粘贴场景数据...'"
        ></textarea>
        <div class="flex gap-2 mt-3">
          <button
            class="flex-1 py-2 rounded-lg bg-secondary text-secondary-foreground text-sm"
            @click="showImportDialog = false"
          >
            {{ t('actions.cancel') || '取消' }}
          </button>
          <button
            class="flex-1 py-2 rounded-lg bg-primary text-primary-foreground text-sm"
            @click="handleImport"
          >
            {{ t('actions.confirm') || '确认' }}
          </button>
        </div>
      </div>
    </div>
  </Layout>
</template>
