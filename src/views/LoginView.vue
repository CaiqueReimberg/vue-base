<script setup lang="ts">
import { ref, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth/auth.store'
import { authApi } from '@/api/auth.api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import MonthBar from '@/components/dashboard/MonthBar.vue'
import { HeartHandshake } from 'lucide-vue-next'

const config = useRuntimeConfig()
const appVersion = config.public.appVersion || '1.0.0'
const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

type Mode = 'login' | 'register'

const mode = ref<Mode>('login')

const email = ref('')
const password = ref('')
const name = ref('')
const passwordConfirm = ref('')

const loading = ref(false)
const error = ref('')

function getTokenFromResponse(res: { access_token?: string }): string | null {
  return res.access_token ?? null
}

const modeOptions = [
  { value: 'login', label: 'Entrar' },
  { value: 'register', label: 'Criar conta' },
]

function setMode(next: string) {
  mode.value = next as Mode
  error.value = ''
}

async function submitLogin() {
  error.value = ''
  if (!email.value.trim()) {
    error.value = 'Informe o email.'
    return
  }
  if (!password.value) {
    error.value = 'Informe a senha.'
    return
  }
  loading.value = true
  try {
    const res = await authApi.login({ email: email.value.trim(), password: password.value })
    const token = getTokenFromResponse(res)
    if (!token) {
      error.value = 'Resposta da API sem access_token.'
      return
    }
    authStore.setToken(token)
    await authStore.fetchProfile()
    await nextTick()
    if (!authStore.isPremium) {
      await router.push('/profile')
      return
    }
    const redirect = (route.query.redirect as string) || '/'
    await router.push(redirect)
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Falha ao entrar. Verifique email e senha.'
  } finally {
    loading.value = false
  }
}

async function submitRegister() {
  error.value = ''
  const n = name.value.trim()
  if (!n) {
    error.value = 'Informe seu nome.'
    return
  }
  if (!email.value.trim()) {
    error.value = 'Informe o email.'
    return
  }
  if (!password.value) {
    error.value = 'Informe a senha.'
    return
  }
  if (password.value.length < 6) {
    error.value = 'A senha deve ter no mínimo 6 caracteres.'
    return
  }
  if (password.value !== passwordConfirm.value) {
    error.value = 'As senhas não coincidem.'
    return
  }
  loading.value = true
  try {
    const res = await authApi.register({
      email: email.value.trim(),
      name: n,
      password: password.value,
    })
    const token = getTokenFromResponse(res)
    if (!token) {
      error.value = 'Resposta da API sem access_token.'
      return
    }
    authStore.setToken(token)
    await authStore.fetchProfile()
    await nextTick()
    if (!authStore.isPremium) {
      await router.push('/profile')
      return
    }
    const redirect = (route.query.redirect as string) || '/'
    await router.push(redirect)
  } catch (e) {
    error.value =
      e instanceof Error ? e.message : 'Não foi possível criar a conta. Tente novamente.'
  } finally {
    loading.value = false
  }
}

async function submit() {
  if (mode.value === 'login') {
    await submitLogin()
  } else {
    await submitRegister()
  }
}
</script>

<template>
  <div class="grid min-h-dvh grid-rows-[auto_1fr] bg-background lg:grid-cols-2 lg:grid-rows-1">
    <aside class="flex flex-col justify-between gap-8 border-b border-border bg-month p-6 text-month-foreground lg:border-b-0 lg:border-r lg:p-12">
      <div class="flex items-center gap-2.5">
        <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <HeartHandshake class="h-5 w-5" />
        </div>
        <span class="font-display text-lg font-bold">DuoPact</span>
      </div>

      <div class="max-w-lg">
        <h1 class="text-balance text-3xl font-extrabold leading-[1.05] tracking-tight sm:text-4xl lg:text-6xl">
          O mês de vocês, do salário ao que sobra
        </h1>
        <p class="mt-4 max-w-md text-sm leading-relaxed text-month-foreground/75">
          Veja o que já foi pago, o que ainda vence, quanto vai para a reserva e quanto está livre.
        </p>

        <div class="mt-8 hidden lg:block" aria-hidden="true">
          <MonthBar :paid="30" :pending="28" :savings="14" :free="28" />
          <ul class="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-month-foreground/80">
            <li class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-emerald-400" />Pago</li>
            <li class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-amber-400" />Contas a pagar</li>
            <li class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-sky-300" />Guardar</li>
            <li class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-month-foreground" />Livre</li>
          </ul>
        </div>
      </div>

      <p class="hidden text-xs text-month-foreground/60 lg:block">Versão {{ appVersion }}</p>
    </aside>

    <main class="flex items-start justify-center px-5 py-8 lg:items-center lg:p-12">
      <div class="w-full max-w-sm">
        <Segmented
          :model-value="mode"
          :options="modeOptions"
          label="Entrar ou criar conta"
          class="mb-6 flex w-full"
          @update:model-value="setMode"
        />

        <form class="space-y-4" @submit.prevent="submit">
          <div
            v-if="error"
            role="alert"
            class="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
          >
            {{ error }}
          </div>

        <div v-if="mode === 'register'" class="space-y-1.5">
          <label for="register-name" class="block text-xs font-semibold text-foreground">Nome</label>
          <Input
            id="register-name"
            v-model="name"
            type="text"
            autocomplete="name"
            placeholder="Seu nome"
            class="h-11 bg-card"
            required
          />
        </div>

        <div class="space-y-1.5">
          <label for="login-email" class="block text-xs font-semibold text-foreground">Email</label>
          <Input
            id="login-email"
            v-model="email"
            type="email"
            autocomplete="email"
            placeholder="seu@email.com"
            class="h-11 bg-card"
            required
          />
        </div>

        <div class="space-y-1.5">
          <label for="login-password" class="block text-xs font-semibold text-foreground">Senha</label>
          <Input
            id="login-password"
            v-model="password"
            type="password"
            :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
            placeholder="Mínimo de 6 caracteres"
            minlength="6"
            class="h-11 bg-card"
            required
          />
        </div>

        <div v-if="mode === 'register'" class="space-y-1.5">
          <label for="register-password-confirm" class="block text-xs font-semibold text-foreground">Confirmar senha</label>
          <Input
            id="register-password-confirm"
            v-model="passwordConfirm"
            type="password"
            autocomplete="new-password"
            placeholder="Repita a senha"
            minlength="6"
            class="h-11 bg-card"
            required
          />
        </div>

          <Button type="submit" size="lg" class="h-11 w-full" :disabled="loading">
            {{
              loading
                ? mode === 'login'
                  ? 'Entrando…'
                  : 'Criando conta…'
                : mode === 'login'
                  ? 'Entrar'
                  : 'Criar conta'
            }}
          </Button>
        </form>
      </div>
    </main>
  </div>
</template>
