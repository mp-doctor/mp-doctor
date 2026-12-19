<script setup lang="ts">
// Adapted from shadcn-vue's New York Select for the standalone report stylesheet.
import {
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from 'reka-ui'
import type mountSelect from './controls'

/**
 * Accessible trigger metadata and the selection shared with report scripts.
 */
interface Props {
  /**
   * Unique trigger ID.
   */
  id: string
  /**
   * Accessible trigger name.
   */
  label: string
  /**
   * Reactive options, selected value and change handler.
   */
  state: NonNullable<ReturnType<typeof mountSelect>>
}

const { id, label, state } = defineProps<Props>()

/**
 * Reka reserves the empty string for clearing a selection. Prefix every value
 * so the main package and filter reset options remain selectable.
 * @param encoded - Choice with its leading prefix.
 */
function choose(encoded: unknown) {
  if (typeof encoded !== 'string') {
    return
  }

  state.value = encoded.slice(1)
  state.onchange?.()
}
</script>

<template>
  <SelectRoot
    :model-value="'=' + state.value"
    @update:model-value="choose"
  >
    <SelectTrigger
      :id="id"
      data-slot="select-trigger"
      :aria-label="label"
    >
      <SelectValue data-slot="select-value" />
      <SelectIcon as-child>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </SelectIcon>
    </SelectTrigger>
    <SelectPortal>
      <SelectContent
        data-slot="select-content"
        position="popper"
        :side-offset="4"
        :collision-padding="8"
      >
        <SelectViewport>
          <SelectItem
            v-for="[value, text] in state.options"
            :key="value"
            data-slot="select-item"
            :value="'=' + value"
          >
            <SelectItemIndicator aria-hidden="true">✓</SelectItemIndicator>
            <SelectItemText>{{ text }}</SelectItemText>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
