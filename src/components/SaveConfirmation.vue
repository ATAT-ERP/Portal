<template>
  <div class="save-confirmation-region" role="status" aria-live="polite">
    <Transition name="save-confirmation">
      <div v-if="saveConfirmation.visible" class="save-confirmation">
        <span class="save-confirmation-icon" aria-hidden="true"><Check /></span>
        <span class="save-confirmation-message">{{ saveConfirmation.message }}</span>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { Check } from '@lucide/vue'
import { saveConfirmation } from '../stores/saveConfirmation.store'
import '../assets/css/SaveConfirmation.css'
</script>