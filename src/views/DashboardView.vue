<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Sheet } from '@/components/ui/sheet'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Skeleton } from '@/components/ui/skeleton'
import TruncatedText from '@/components/ui/tooltip/TruncatedText.vue'
import PremiumOnboarding from '@/components/dashboard/PremiumOnboarding.vue'
import IncomeEntrySheet from '@/components/incomes/IncomeEntrySheet.vue'
import {
  useDashboardStore,
  type DashboardPaidItem,
  type DashboardPendingItem,
} from '@/stores/dashboard/dashboard.store'
import { useAccountsStore } from '@/stores/accounts/accounts.store'
import { useAuthStore } from '@/stores/auth/auth.store'
import { useThemeStore } from '@/stores/theme/theme.store'
import { useToastStore } from '@/stores/toast/toast.store'
import { cardsApi } from '@/api/cards.api'
import {
  categoriesApi,
  inferExpenseCategoryFromText,
  sortExpenseCategoriesForPicker,
  type CategoryItem,
} from '@/api/categories.api'
import { recurringApi } from '@/api/recurring.api'
import { transactionsApi } from '@/api/transactions.api'
import { usersApi } from '@/api/users.api'
import type { Card as CreditCardItem } from '@/types/card'
import { formatPeriodLabel, shiftReferenceMonth } from '@/utils/month'
import { isMyResource, ownerBadgeLabel, payerBadgeLabel, personShortName } from '@/utils/owner'
import type { DebtCategory } from '@/types/transaction'
import {
  Calendar,
  Car,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  GraduationCap,
  Home,
  Landmark,
  Layers,
  PauseCircle,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  Repeat,
  ShoppingBag,
  Sparkles,
  Trash2,
  TrendingUp,
  Undo2,
  Users,
  Wallet,
} from 'lucide-vue-next'

const dashboardStore = useDashboardStore()
const accountsStore = useAccountsStore()
const authStore = useAuthStore()
const themeStore = useThemeStore()
const toastStore = useToastStore()

const { hideValues } = storeToRefs(themeStore)
const { accounts: vaultAccounts } = storeToRefs(accountsStore)

const {
  loading,
  error,
  periodLabel,
  referenceMonth,
  pendingItems,
  paidItems,
  monthlyPlan,
  commitment,
  daysRemaining,
  formatCurrency,
} = storeToRefs(dashboardStore)

const hasPartner = computed(() => Boolean(authStore.profile?.partner))
const myShortName = computed(() => personShortName(authStore.profile) || 'Você')
const partnerShortName = computed(
  () => personShortName(authStore.profile?.partner) || 'Par',
)
const coupleShareOverview = computed(() =>
  Boolean(authStore.profile?.family?.shareOverview ?? commitment.value?.shareOverview),
)
const partnerOverview = computed(() => commitment.value?.partnerOverview ?? null)
const togglingCoupleOverview = ref(false)
const coupleDrawerOpen = ref(false)
const mobileBillsTab = ref<'pending' | 'paid'>('pending')

async function toggleCoupleOverview() {
  if (!hasPartner.value || togglingCoupleOverview.value) return
  togglingCoupleOverview.value = true
  const nextVal = !coupleShareOverview.value
  try {
    const updated = await usersApi.updatePartnerSettings({ shareOverview: nextVal })
    authStore.profile = updated
    await dashboardStore.fetchSummary(referenceMonth.value)
    toastStore.success(
      nextVal
        ? 'Visão discriminada do casal habilitada!'
        : 'Visão discriminada do casal ocultada.',
    )
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao atualizar preferência do casal.')
  } finally {
    togglingCoupleOverview.value = false
  }
}

// Patrimônio em CDBs separado: soma nos seus cards apenas as SUAS contas
const myVaultAccounts = computed(() =>
  vaultAccounts.value.filter((a) => isMyResource(a.owner ?? null, authStore.currentUserId)),
)
const partnerSharedVaultAccounts = computed(() =>
  vaultAccounts.value.filter((a) => !isMyResource(a.owner ?? null, authStore.currentUserId)),
)
const mySavedBalance = computed(() =>
  myVaultAccounts.value.reduce((sum, a) => sum + Number(a.balance || 0), 0),
)
const partnerSharedSavedBalance = computed(() =>
  partnerSharedVaultAccounts.value.reduce((sum, a) => sum + Number(a.balance || 0), 0),
)

// 1. Drawer: Editar Renda + Meta de Guardar + Entrada rápida
const planDrawerOpen = ref(false)
const incomeSheetOpen = ref(false)
const incomeInput = ref<number | ''>('')
const savingsInput = ref<number | ''>('')
const savingPlan = ref(false)

// 2. Drawer: Check-in de fim de mês ("Quanto sobrou na conta?")
const checkinDrawerOpen = ref(false)
const leftoverInput = ref<number | ''>('')
const savingCheckin = ref(false)

// 3. Drawer: Compra Pontual (já paga), Conta Fixa, Fatura de Cartão OU Financiamento direto na Home!
type AddExpenseMode = 'spot' | 'recurring' | 'card_invoice' | 'debt'
const addDrawerOpen = ref(false)
const addMode = ref<AddExpenseMode>('spot')
const myCards = ref<CreditCardItem[]>([])
const loadingMyCards = ref(false)
const selectedCardId = ref<string>('new')
const billName = ref('')
const billAmount = ref<number | ''>('')
const billDueDay = ref<number | ''>(10)
const spotDate = ref('')
const spotCategoryId = ref('')
const spotCategoryManual = ref(false)
const expenseCategories = ref<CategoryItem[]>([])
const billInstallments = ref<number | ''>(10)
const billDebtCategory = ref<DebtCategory>('other')
const billShared = ref(false)
const submitting = ref(false)

const INSTALLMENT_COUNT_CHIPS = [2, 3, 4, 6, 10, 12, 24, 36]

const QUICK_INSTALLMENT_PRESETS: Array<{
  title: string
  installments: number
  category: DebtCategory
}> = [
  { title: 'IPTU', installments: 10, category: 'other' },
  { title: 'IPVA', installments: 5, category: 'car' },
  { title: 'Seguro', installments: 6, category: 'other' },
  { title: 'Matrícula / Curso', installments: 6, category: 'student' },
  { title: 'Compra parcelada', installments: 10, category: 'other' },
  { title: 'Financiamento', installments: 36, category: 'car' },
]

const installmentEndMonthLabel = computed(() => {
  const count = Math.max(Number(billInstallments.value) || 1, 1)
  const ym = referenceMonth.value || new Date().toISOString().slice(0, 7)
  return formatPeriodLabel(shiftReferenceMonth(ym, count - 1))
})

const installmentEstimatedTotal = computed(() => {
  const amt = Number(billAmount.value) || 0
  const count = Math.max(Number(billInstallments.value) || 1, 1)
  return amt * count
})

const quickCategoryChips = computed(() => expenseCategories.value.slice(0, 8))

const QUICK_SPOT_PRESETS = [
  'Padaria',
  'Mercado',
  'Almoço / Lanche',
  'Farmácia',
  'Transporte',
  'Lazer',
]

const selectedExistingCard = computed(() =>
  selectedCardId.value !== 'new'
    ? myCards.value.find((c) => c.id === selectedCardId.value) ?? null
    : null,
)

const CARD_INVOICE_PRESETS = [
  'Nubank',
  'Itaú',
  'Inter',
  'C6 Bank',
  'XP',
  'Santander',
  'Bradesco',
]

const DEBT_CATEGORIES: Array<{
  value: DebtCategory
  shortLabel: string
  icon: any
}> = [
  { value: 'other', shortLabel: 'Imposto / Conta', icon: Receipt },
  { value: 'home', shortLabel: 'Casa / Imóvel', icon: Home },
  { value: 'car', shortLabel: 'Veículo', icon: Car },
  { value: 'student', shortLabel: 'Estudos', icon: GraduationCap },
  { value: 'personal_loan', shortLabel: 'Empréstimo', icon: Landmark },
]

// Filtro de visão: apenas Individual (padrão) e Casal
const scopeFilter = ref<'individual' | 'shared'>('individual')

function isAddedByMe(item: { owner?: { id: string } | null }): boolean {
  return isMyResource(item.owner as any, authStore.currentUserId)
}

function isExternalPaidByMe(item: DashboardPaidItem): boolean {
  return (
    !isAddedByMe(item) &&
    Boolean(authStore.currentUserId && item.paidBy?.id === authStore.currentUserId)
  )
}

function isMyBillPaidByPartner(item: DashboardPaidItem): boolean {
  return (
    isAddedByMe(item) &&
    Boolean(
      item.paidBy?.id &&
        authStore.currentUserId &&
        item.paidBy.id !== authStore.currentUserId,
    )
  )
}

const filteredPendingItems = computed(() => {
  if (scopeFilter.value === 'shared') {
    return pendingItems.value.filter((i) => Boolean(i.isShared) && i.kind !== 'savings')
  }
  // Individual: todas as contas que EU adicionei (+ minha meta de guardar)
  return pendingItems.value.filter((i) => isAddedByMe(i))
})

const filteredPaidItems = computed(() => {
  if (scopeFilter.value === 'shared') {
    return paidItems.value.filter((i) => Boolean(i.isShared) && i.kind !== 'savings')
  }
  // Individual: contas que EU adicionei + contas do casal do parceiro que EU paguei (item pago externo)
  return paidItems.value.filter((i) => isAddedByMe(i) || isExternalPaidByMe(i))
})

const filteredPendingTotal = computed(() =>
  filteredPendingItems.value.reduce((s, i) => s + i.amount, 0),
)

const filteredPaidTotal = computed(() =>
  filteredPaidItems.value
    .filter((i) => scopeFilter.value === 'shared' || !isMyBillPaidByPartner(i))
    .reduce((s, i) => s + i.amount, 0),
)

const filteredSpotPaidItems = computed(() =>
  filteredPaidItems.value.filter((i) => i.kind === 'transaction' && !i.canUnmarkPaid),
)

const filteredSpotPaidTotal = computed(() =>
  filteredSpotPaidItems.value.reduce((s, i) => s + i.amount, 0),
)

const filteredTotalCount = computed(
  () => filteredPendingItems.value.length + filteredPaidItems.value.length,
)

const filteredProgressPercent = computed(() => {
  const total = filteredPendingTotal.value + filteredPaidTotal.value
  if (total <= 0) return 0
  return Math.round((filteredPaidTotal.value / total) * 100)
})

const sharedTotalBills = computed(() => {
  const pend = pendingItems.value
    .filter((i) => i.isShared && i.kind !== 'savings')
    .reduce((s, i) => s + i.amount, 0)
  const paid = paidItems.value
    .filter((i) => i.isShared && i.kind !== 'savings')
    .reduce((s, i) => s + i.amount, 0)
  return pend + paid
})

const sharedItemsCount = computed(
  () =>
    pendingItems.value.filter((i) => i.isShared && i.kind !== 'savings').length +
    paidItems.value.filter((i) => i.isShared && i.kind !== 'savings').length,
)

function pendingSecondaryText(item: DashboardPendingItem): string {
  const parts: string[] = []
  const owner = ownerBadgeLabel(item.owner, authStore.currentUserId)
  if (owner) parts.push(`De ${owner}`)
  if (item.kind === 'savings') {
    parts.push('Meta de reserva do mês')
  } else if (item.dueDay && item.status === 'pending') {
    parts.push(item.statusLabel)
  } else if (!item.dueDay && item.subtitle) {
    parts.push(item.subtitle)
  }
  return parts.join(' · ')
}

function paidSecondaryText(item: DashboardPaidItem): string {
  const parts: string[] = []
  const owner = ownerBadgeLabel(item.owner, authStore.currentUserId)
  if (owner) parts.push(`De ${owner}`)
  if (item.isShared && !isExternalPaidByMe(item)) {
    const payer = payerBadgeLabel(item.paidBy)
    if (payer) parts.push(payer)
  }
  if (item.paidDateLabel) parts.push(item.paidDateLabel)
  return parts.join(' · ')
}

// Placar de quem já pagou quanto nas contas compartilhadas do mês
const sharedPaidByMe = computed(() =>
  paidItems.value
    .filter(
      (i) =>
        i.isShared &&
        i.kind !== 'savings' &&
        i.paidBy?.id === authStore.currentUserId,
    )
    .reduce((s, i) => s + i.amount, 0),
)

const sharedPaidByPartner = computed(() =>
  paidItems.value
    .filter(
      (i) =>
        i.isShared &&
        i.kind !== 'savings' &&
        i.paidBy?.id &&
        i.paidBy.id !== authStore.currentUserId,
    )
    .reduce((s, i) => s + i.amount, 0),
)

// Suas contas: contas que VOCÊ adicionou (pendentes ou pagas por você) + itens externos do casal que VOCÊ pagou
const myOwnPendingBills = computed(() =>
  pendingItems.value.filter((i) => i.kind !== 'savings' && isAddedByMe(i)),
)

const myOwnPaidBills = computed(() =>
  paidItems.value.filter(
    (i) =>
      i.kind !== 'savings' &&
      ((isAddedByMe(i) && !isMyBillPaidByPartner(i)) || isExternalPaidByMe(i)),
  ),
)

const baseConfiguredIncome = computed(
  () => monthlyPlan.value?.baseMonthlyIncome ?? monthlyPlan.value?.monthlyIncome ?? 0,
)
const incomesEntriesTotal = computed(() => monthlyPlan.value?.incomesTotal ?? 0)
const incomesEntriesCount = computed(() => monthlyPlan.value?.incomesCount ?? 0)
const configuredIncome = computed(() => monthlyPlan.value?.monthlyIncome ?? 0)
const configuredSavings = computed(() => monthlyPlan.value?.savingsGoal ?? 0)
const isSavingsPaid = computed(() => Boolean(monthlyPlan.value?.savingsPaid))
const endOfMonthLeftover = computed(() => monthlyPlan.value?.endOfMonthLeftover ?? null)

const totalMonthBills = computed(
  () =>
    myOwnPendingBills.value.reduce((s, i) => s + i.amount, 0) +
    myOwnPaidBills.value.reduce((s, i) => s + i.amount, 0),
)

const totalBillsCount = computed(
  () => myOwnPendingBills.value.length + myOwnPaidBills.value.length,
)

const afterBillsAmount = computed(
  () => configuredIncome.value - totalMonthBills.value,
)

const freeToSpendAmount = computed(
  () => configuredIncome.value - totalMonthBills.value - configuredSavings.value,
)

const freePerWeekAmount = computed(() => {
  if (freeToSpendAmount.value <= 0) return 0
  return freeToSpendAmount.value / 4
})

const freePerDayRemaining = computed(() => {
  if (freeToSpendAmount.value <= 0) return 0
  const days = Math.max(daysRemaining.value || 15, 1)
  return freeToSpendAmount.value / days
})

const actualFreeSpent = computed(() => {
  if (endOfMonthLeftover.value == null) return null
  return Math.max(freeToSpendAmount.value - endOfMonthLeftover.value, 0)
})

const totalSavedInMonth = computed(() => {
  if (endOfMonthLeftover.value == null) return null
  return configuredSavings.value + endOfMonthLeftover.value
})

watch(
  monthlyPlan,
  (plan) => {
    if (plan && !planDrawerOpen.value) {
      const baseInc = plan.baseMonthlyIncome ?? plan.monthlyIncome ?? 0
      incomeInput.value = baseInc > 0 ? baseInc : ''
      savingsInput.value = plan.savingsGoal > 0 ? plan.savingsGoal : ''
      leftoverInput.value =
        plan.endOfMonthLeftover != null ? plan.endOfMonthLeftover : ''
    }
  },
  { immediate: true },
)

const initialSummaryLoaded = ref(false)

async function loadExpenseCategories() {
  try {
    const list = await categoriesApi.list('expense')
    expenseCategories.value = sortExpenseCategoriesForPicker(list)
  } catch {
    // silencioso
  }
}

watch(billName, (val) => {
  if (addMode.value !== 'spot' || spotCategoryManual.value) return
  const inferred = inferExpenseCategoryFromText(expenseCategories.value, val)
  if (inferred) {
    spotCategoryId.value = inferred
  }
})

onMounted(async () => {
  await Promise.all([
    dashboardStore.fetchSummary(),
    accountsStore.fetchAll(),
    loadExpenseCategories(),
  ])
  initialSummaryLoaded.value = true
  if (dashboardStore.error) {
    toastStore.error(dashboardStore.error)
  }
})

function openPlanDrawer() {
  incomeInput.value = baseConfiguredIncome.value > 0 ? baseConfiguredIncome.value : ''
  savingsInput.value = configuredSavings.value > 0 ? configuredSavings.value : ''
  planDrawerOpen.value = true
}

async function handleIncomeSaved() {
  await dashboardStore.fetchSummary(referenceMonth.value)
}

async function handleSavePlan() {
  const inc = Number(incomeInput.value) || 0
  const sav = Number(savingsInput.value) || 0
  if (inc < 0 || sav < 0) {
    toastStore.error('Os valores não podem ser negativos.')
    return
  }
  savingPlan.value = true
  try {
    await dashboardStore.saveMonthlyPlan({
      monthlyIncome: inc,
      savingsGoal: sav,
    })
    planDrawerOpen.value = false
    toastStore.success('Planejamento do mês atualizado!')
  } catch {
    toastStore.error('Não foi possível salvar o planejamento.')
  } finally {
    savingPlan.value = false
  }
}

function openCheckinDrawer() {
  leftoverInput.value =
    endOfMonthLeftover.value != null ? endOfMonthLeftover.value : ''
  checkinDrawerOpen.value = true
}

async function handleSaveCheckin() {
  const val = leftoverInput.value === '' ? null : Number(leftoverInput.value)
  if (val !== null && (!Number.isFinite(val) || val < 0)) {
    toastStore.error('Informe um valor válido.')
    return
  }
  savingCheckin.value = true
  try {
    await dashboardStore.saveMonthlyPlan({
      endOfMonthLeftover: val,
    })
    checkinDrawerOpen.value = false
    toastStore.success(
      val !== null
        ? 'Fechamento do mês registrado!'
        : 'Fechamento do mês reaberto.',
    )
  } catch {
    toastStore.error('Erro ao salvar o fechamento do mês.')
  } finally {
    savingCheckin.value = false
  }
}

async function handleClearCheckin() {
  savingCheckin.value = true
  try {
    await dashboardStore.saveMonthlyPlan({
      endOfMonthLeftover: null,
    })
    checkinDrawerOpen.value = false
    toastStore.success('Fechamento removido.')
  } catch {
    toastStore.error('Erro ao limpar fechamento.')
  } finally {
    savingCheckin.value = false
  }
}

async function loadMyCardsForMonth() {
  loadingMyCards.value = true
  try {
    const ym = referenceMonth.value || new Date().toISOString().slice(0, 7)
    const all = await cardsApi.list(ym)
    myCards.value = all.filter((c) => isMyResource(c.owner ?? null, authStore.currentUserId))
    if (addMode.value === 'card_invoice') {
      if (myCards.value.length > 0 && selectedCardId.value === 'new') {
        selectCardInDrawer(myCards.value[0].id)
      } else if (myCards.value.length === 0) {
        selectedCardId.value = 'new'
      }
    }
  } catch {
    // silencioso
  } finally {
    loadingMyCards.value = false
  }
}

function selectCardInDrawer(cardId: string) {
  selectedCardId.value = cardId
  if (cardId === 'new') {
    billName.value = ''
    billAmount.value = ''
    billDueDay.value = 10
    billShared.value = false
    return
  }
  const card = myCards.value.find((c) => c.id === cardId)
  if (!card) return
  billName.value = card.name
  billDueDay.value = card.monthInvoice?.dueDay ?? card.dueDay
  billShared.value = Boolean(card.monthInvoice?.isShared ?? card.shareWithPartner)
  billAmount.value = card.monthInvoice
    ? card.monthInvoice.amount
    : card.analysisTotalAmount && card.analysisTotalAmount > 0
      ? card.analysisTotalAmount
      : ''
}

function defaultDateForActiveMonth(): string {
  const now = new Date()
  const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const activeYm = referenceMonth.value || currentYm
  if (activeYm === currentYm) {
    return `${currentYm}-${String(now.getDate()).padStart(2, '0')}`
  }
  return `${activeYm}-01`
}

function applyInstallmentPreset(preset: {
  title: string
  installments: number
  category: DebtCategory
}) {
  billName.value = preset.title
  billInstallments.value = preset.installments
  billDebtCategory.value = preset.category
}

function switchAddMode(mode: AddExpenseMode) {
  const previousMode = addMode.value
  addMode.value = mode
  if (mode === 'card_invoice') {
    if (myCards.value.length > 0) {
      selectCardInDrawer(myCards.value[0].id)
    } else {
      selectedCardId.value = 'new'
      loadMyCardsForMonth()
    }
  } else {
    // Se estava em Fatura Cartão, limpa o nome automático do cartão; caso contrário preserva o que a pessoa já digitou!
    if (previousMode === 'card_invoice') {
      billName.value = ''
      billAmount.value = ''
    }
    if (!spotDate.value) {
      spotDate.value = defaultDateForActiveMonth()
    }
  }
}

function openAddDrawer(mode?: AddExpenseMode) {
  const initialMode: AddExpenseMode =
    mode ?? (totalBillsCount.value === 0 ? 'recurring' : 'spot')
  addMode.value = initialMode
  selectedCardId.value = 'new'
  billName.value = ''
  billAmount.value = ''
  billDueDay.value = 10
  spotDate.value = defaultDateForActiveMonth()
  spotCategoryId.value = ''
  spotCategoryManual.value = false
  billInstallments.value = 10
  billDebtCategory.value = 'other'
  billShared.value = scopeFilter.value === 'shared' && hasPartner.value
  addDrawerOpen.value = true
  loadMyCardsForMonth()
  if (expenseCategories.value.length === 0) {
    loadExpenseCategories()
  }
}

async function submitNewBill() {
  const amount = Number(billAmount.value)
  if (!Number.isFinite(amount) || amount <= 0) {
    toastStore.error('Informe um valor válido maior que zero.')
    return
  }

  if (addMode.value === 'card_invoice') {
    if (selectedCardId.value === 'new' && !billName.value.trim()) {
      toastStore.error('Informe o nome do cartão.')
      return
    }
  } else if (!billName.value.trim()) {
    toastStore.error(
      addMode.value === 'spot' ? 'Informe o que você comprou.' : 'Informe o nome da conta.',
    )
    return
  }

  submitting.value = true
  const ym = referenceMonth.value || new Date().toISOString().slice(0, 7)
  const dayStr = String(Math.min(Math.max(Number(billDueDay.value) || 10, 1), 28)).padStart(2, '0')

  try {
    let wasDeduplicated = false
    let displayTitle = billName.value.trim()

    if (addMode.value === 'spot') {
      const chosenDate =
        spotDate.value && /^\d{4}-\d{2}-\d{2}$/.test(spotDate.value)
          ? spotDate.value
          : defaultDateForActiveMonth()
      const paidIso = new Date(`${chosenDate}T12:00:00`).toISOString()

      await transactionsApi.createExpense({
        description: displayTitle,
        amount,
        occurredAt: paidIso,
        paidAt: paidIso,
        status: 'cleared',
        referenceMonth: ym,
        categoryId: spotCategoryId.value || undefined,
        isShared: billShared.value,
      })

      mobileBillsTab.value = 'paid'
      toastStore.success(`${displayTitle} registrado em Já Paguei!`)
      addDrawerOpen.value = false
      await dashboardStore.fetchSummary(ym)
      return
    } else if (addMode.value === 'card_invoice') {
      let targetCardId = selectedCardId.value
      if (targetCardId === 'new') {
        const createdCard = await cardsApi.create({
          name: billName.value.trim(),
          dueDay: billDueDay.value ? Number(billDueDay.value) : 10,
          shareWithPartner: billShared.value,
        })
        targetCardId = createdCard.id
        displayTitle = `Fatura ${createdCard.name}`
      } else if (selectedExistingCard.value) {
        displayTitle = `Fatura ${selectedExistingCard.value.name}`
      }

      const invRes = await cardsApi.upsertMonthlyInvoice(targetCardId, {
        referenceMonth: ym,
        amount,
        dueDay: billDueDay.value ? Number(billDueDay.value) : undefined,
        isShared: billShared.value,
      })
      wasDeduplicated = invRes.status === 'updated' || invRes.status === 'already_paid'
    } else if (addMode.value === 'recurring') {
      const res = (await recurringApi.create({
        name: displayTitle,
        kind: 'fixed_bill',
        transactionType: 'expense',
        frequency: 'monthly',
        amount,
        dueDay: billDueDay.value ? Number(billDueDay.value) : undefined,
        startDate: `${ym}-01`,
        referenceMonth: ym,
        isShared: billShared.value,
      })) as { deduplicated?: boolean; name?: string } | undefined
      wasDeduplicated = Boolean(res?.deduplicated)
    } else {
      const totalParcels = Math.max(Number(billInstallments.value) || 1, 1)
      await transactionsApi.createDebtExpense({
        description: displayTitle,
        amount,
        installmentTotal: totalParcels,
        debtCategory: billDebtCategory.value,
        occurredAt: new Date(`${ym}-${dayStr}T12:00:00`).toISOString(),
        dueDate: `${ym}-${dayStr}`,
        referenceMonth: ym,
        isShared: billShared.value,
      })
      mobileBillsTab.value = 'pending'
      toastStore.success(
        `${displayTitle} cadastrado em ${totalParcels} parcelas (1ª em ${periodLabel.value})!`,
      )
      addDrawerOpen.value = false
      await dashboardStore.fetchSummary(ym)
      return
    }

    toastStore.success(
      wasDeduplicated
        ? `${displayTitle} teve o valor deste mês atualizado!`
        : `${displayTitle} lançado no mês!`,
    )
    addDrawerOpen.value = false
    await dashboardStore.fetchSummary(ym)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao adicionar conta')
  } finally {
    submitting.value = false
  }
}

async function handlePrevMonth() {
  await dashboardStore.changeMonth(-1)
}

async function handleNextMonth() {
  await dashboardStore.changeMonth(1)
}

async function handleCurrentMonth() {
  const now = new Date()
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  await dashboardStore.fetchSummary(ym)
}

// 4. Drawer: Ajustar valor do mês (ex: Luz que varia todo mês) ou Confirmar Pagamento
const itemDrawerOpen = ref(false)
const itemDrawerMode = ref<'pay' | 'edit'>('pay')
const selectedItem = ref<DashboardPendingItem | DashboardPaidItem | null>(null)
const selectedItemTitle = ref('')
const selectedItemCategoryId = ref('')
const selectedItemAmount = ref<number | ''>('')
const selectedVaultAccountId = ref<string>('')
const selectedPayerUserId = ref<string>('')
const savingItemAction = ref(false)

function openItemDrawer(
  item: DashboardPendingItem | DashboardPaidItem,
  mode: 'pay' | 'edit',
) {
  selectedItem.value = item
  selectedItemTitle.value = item.title
  selectedItemCategoryId.value =
    'categoryId' in item && item.categoryId ? item.categoryId : ''
  selectedItemAmount.value = item.amount
  itemDrawerMode.value = mode
  selectedPayerUserId.value = authStore.currentUserId || ''
  if (item.kind === 'savings' && myVaultAccounts.value.length > 0 && !selectedVaultAccountId.value) {
    selectedVaultAccountId.value = myVaultAccounts.value[0].id
  }
  if (item.kind === 'transaction' && expenseCategories.value.length === 0) {
    loadExpenseCategories()
  }
  itemDrawerOpen.value = true
}

async function handleConfirmItemDrawer(alsoMarkPaid = false) {
  const item = selectedItem.value
  if (!item) return
  const numAmount = Number(selectedItemAmount.value)
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    toastStore.error('Informe um valor válido maior que zero.')
    return
  }
  if (itemDrawerMode.value === 'edit' && item.kind === 'transaction' && !selectedItemTitle.value.trim()) {
    toastStore.error('Informe a descrição do gasto.')
    return
  }

  savingItemAction.value = true
  try {
    if (itemDrawerMode.value === 'pay' || alsoMarkPaid) {
      await dashboardStore.markPendingItemAsPaid(
        item as DashboardPendingItem,
        numAmount,
        item.isShared && selectedPayerUserId.value ? selectedPayerUserId.value : undefined,
      )
      if (item.kind === 'savings' && selectedVaultAccountId.value) {
        const targetVault = myVaultAccounts.value.find((a) => a.id === selectedVaultAccountId.value)
        await accountsStore.adjustBalance(selectedVaultAccountId.value, numAmount)
        toastStore.success(
          `${formatCurrency.value(numAmount)} guardados em ${targetVault?.name ?? 'sua reserva'}!`,
        )
      } else {
        toastStore.success(`${item.title} pago (${formatCurrency.value(numAmount)})!`)
      }
    } else {
      const updatedTitle =
        item.kind === 'transaction' ? selectedItemTitle.value.trim() : undefined
      const updatedCategoryId =
        item.kind === 'transaction' ? selectedItemCategoryId.value || null : undefined
      await dashboardStore.updateItemMonthAmount(
        item,
        numAmount,
        updatedTitle,
        updatedCategoryId,
      )
      toastStore.success(
        `${updatedTitle || item.title} atualizado para ${formatCurrency.value(numAmount)}!`,
      )
    }
    itemDrawerOpen.value = false
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao atualizar conta')
  } finally {
    savingItemAction.value = false
  }
}

async function handleMarkPaid(item: DashboardPendingItem) {
  openItemDrawer(item, 'pay')
}

async function handleUnmarkPaid(item: DashboardPaidItem) {
  try {
    await dashboardStore.unmarkPaidItem(item)
    toastStore.success(`${item.title} voltou para pendentes.`)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao desfazer')
  }
}

async function handleRemovePaidSpot(item: DashboardPaidItem) {
  try {
    await dashboardStore.removePaidTransaction(item)
    toastStore.success(`${item.title} removido dos gastos pagos.`)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao excluir compra pontual')
  }
}

const recurringRemoveSheetOpen = ref(false)
const pendingRecurringToManage = ref<DashboardPendingItem | null>(null)
const managingRecurringRemove = ref(false)

async function handleRemovePending(item: DashboardPendingItem) {
  if (item.kind === 'recurring') {
    pendingRecurringToManage.value = item
    recurringRemoveSheetOpen.value = true
    return
  }
  try {
    await dashboardStore.removePendingItem(item)
    toastStore.success(`${item.title} removido.`)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao remover conta')
  }
}

async function handleDashboardPauseRecurring() {
  const item = pendingRecurringToManage.value
  if (!item || managingRecurringRemove.value) return
  managingRecurringRemove.value = true
  try {
    await dashboardStore.pauseRecurringItem(item)
    recurringRemoveSheetOpen.value = false
    pendingRecurringToManage.value = null
    toastStore.success(`${item.title} pausada a partir de ${periodLabel.value} (histórico mantido).`)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao pausar conta fixa')
  } finally {
    managingRecurringRemove.value = false
  }
}

async function handleDashboardDeleteRecurring() {
  const item = pendingRecurringToManage.value
  if (!item || managingRecurringRemove.value) return
  managingRecurringRemove.value = true
  try {
    await dashboardStore.removePendingItem(item)
    recurringRemoveSheetOpen.value = false
    pendingRecurringToManage.value = null
    toastStore.success(`${item.title} excluída permanentemente.`)
  } catch (e) {
    toastStore.error(e instanceof Error ? e.message : 'Erro ao excluir conta fixa')
  } finally {
    managingRecurringRemove.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-5xl px-3.5 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5">
    <!-- Cabeçalho Responsivo: Mês + Botões sem estourar na lateral do celular -->
    <header class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex w-full items-center justify-between gap-1 rounded-xl border border-border bg-card p-1 shadow-2xs sm:w-auto sm:inline-flex sm:justify-start">
        <Button
          variant="ghost"
          size="icon"
          class="h-8 w-8 rounded-lg shrink-0"
          aria-label="Mês anterior"
          @click="handlePrevMonth"
        >
          <ChevronLeft class="h-4 w-4" />
        </Button>

        <button
          type="button"
          class="inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-2.5 py-1 text-sm font-bold tracking-tight text-foreground hover:text-primary transition-colors"
          title="Voltar para o mês atual"
          @click="handleCurrentMonth"
        >
          <Calendar class="h-3.5 w-3.5 shrink-0 text-primary" />
          <span>{{ periodLabel || 'Hoje' }}</span>
        </button>

        <Button
          variant="ghost"
          size="icon"
          class="h-8 w-8 rounded-lg shrink-0"
          aria-label="Próximo mês"
          @click="handleNextMonth"
        >
          <ChevronRight class="h-4 w-4" />
        </Button>
      </div>

      <div class="grid grid-cols-2 gap-2 sm:flex sm:items-center">
        <Button
          variant="outline"
          size="icon"
          class="hidden md:inline-flex h-9 w-9"
          :title="hideValues ? 'Mostrar valores' : 'Ocultar valores (Modo Privacidade)'"
          @click="themeStore.togglePrivacy()"
        >
          <EyeOff v-if="hideValues" class="h-4 w-4 text-primary" />
          <Eye v-else class="h-4 w-4 text-muted-foreground" />
        </Button>

        <Button
          variant="outline"
          size="sm"
          class="h-9 w-full sm:w-auto gap-1.5 px-3 border-emerald-500/35 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
          @click="incomeSheetOpen = true"
        >
          <TrendingUp class="h-4 w-4 shrink-0" />
          <span>Novo ganho</span>
        </Button>

        <Button
          size="sm"
          class="h-9 w-full sm:w-auto gap-1.5 px-3.5"
          @click="openAddDrawer()"
        >
          <Plus class="h-4 w-4 shrink-0" />
          <span>Novo gasto</span>
        </Button>
      </div>
    </header>

    <!-- Tour de Boas Vindas (1º acesso Premium) + Checklist Interativo de Primeiros Passos -->
    <PremiumOnboarding
      :ready="initialSummaryLoaded"
      :configured-income="configuredIncome"
      :configured-savings="configuredSavings"
      :total-bills-count="totalBillsCount"
      @open-plan="incomeSheetOpen = true"
      @open-add-bill="openAddDrawer('recurring')"
    />

    <!-- 1. RESUMO DO MÊS: PROTAGONISMO NO LIVRE PRA GASTAR + EQUAÇÃO ENXUTA -->
    <Card class="overflow-hidden border-primary/25 shadow-sm">
      <div class="flex items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-2.5 sm:px-5">
        <div class="flex min-w-0 items-center gap-2">
          <Sparkles class="h-4 w-4 shrink-0 text-primary" />
          <span class="truncate text-xs font-semibold uppercase tracking-wider text-foreground">
            {{ hasPartner ? `Seu Orçamento (${myShortName})` : 'Resumo do Mês' }}
          </span>
        </div>

        <div class="flex shrink-0 items-center gap-1">
          <Button
            v-if="hasPartner"
            type="button"
            variant="ghost"
            size="xs"
            class="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            @click="coupleDrawerOpen = true"
          >
            <Users class="h-3.5 w-3.5 text-primary" />
            <span>Comparativo casal</span>
          </Button>

          <Button
            v-if="configuredIncome > 0 && endOfMonthLeftover == null"
            variant="ghost"
            size="xs"
            class="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            title="Registrar quanto sobrou no fim do mês"
            @click="openCheckinDrawer"
          >
            <Flag class="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
            <span>Fechar mês</span>
          </Button>
        </div>
      </div>

      <CardContent class="p-3.5 sm:p-5">
        <div v-if="loading && pendingItems.length === 0 && paidItems.length === 0" class="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <Skeleton class="h-24 rounded-xl lg:col-span-5" />
          <Skeleton class="h-24 rounded-xl lg:col-span-7" />
        </div>

        <div v-else class="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:items-stretch">
          <!-- Protagonista: Livre pra gastar -->
          <div
            class="flex flex-col justify-between rounded-xl border p-4 sm:p-5 lg:col-span-5 transition-colors"
            :class="
              freeToSpendAmount >= 0
                ? 'border-emerald-500/35 bg-emerald-500/[0.06] dark:border-primary/35 dark:bg-primary/[0.07]'
                : 'border-rose-500/35 bg-rose-500/[0.05] dark:border-rose-400/30 dark:bg-background'
            "
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Livre pra gastar
              </span>
              <span
                v-if="freeToSpendAmount > 0"
                class="rounded-full border border-emerald-500/25 bg-background/80 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700 dark:border-primary/30 dark:text-primary"
              >
                ~ {{ formatCurrency(freePerWeekAmount) }} / sem
              </span>
              <Wallet
                v-else
                class="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
              />
            </div>

            <div class="mt-2 flex items-baseline justify-between gap-2">
              <div
                class="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums"
                :class="
                  freeToSpendAmount >= 0
                    ? 'text-emerald-700 dark:text-primary'
                    : 'text-rose-600 dark:text-rose-400'
                "
              >
                {{ formatCurrency(freeToSpendAmount) }}
              </div>
            </div>

            <p class="mt-1.5 text-[11px] text-muted-foreground">
              <template v-if="freeToSpendAmount >= 0">
                Saldo livre após descontar suas contas e sua meta de reserva
              </template>
              <template v-else>
                Suas contas e reserva superam a renda atual deste mês
              </template>
            </p>
          </div>

          <!-- Pilares de apoio: Renda · Contas · Guardar (linhas limpas no celular, 3 colunas na Web) -->
          <div class="grid grid-cols-1 divide-y divide-border/70 rounded-xl border border-border bg-background sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:col-span-7">
            <!-- 1. Renda -->
            <div class="flex items-center justify-between gap-3 p-3.5 sm:flex-col sm:items-start sm:justify-between sm:p-4">
              <div class="min-w-0">
                <span class="block text-xs font-medium text-muted-foreground">
                  Renda do mês
                </span>
                <RouterLink
                  v-if="incomesEntriesCount > 0"
                  to="/incomes"
                  class="mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-300"
                >
                  <span>{{ incomesEntriesCount }} {{ incomesEntriesCount === 1 ? 'entrada' : 'entradas' }} · Ver</span>
                  <ChevronRight class="h-3 w-3 shrink-0" />
                </RouterLink>
                <button
                  v-else
                  type="button"
                  class="mt-0.5 block text-left text-[11px] text-muted-foreground hover:text-primary transition-colors"
                  @click="incomeSheetOpen = true"
                >
                  {{ configuredIncome > 0 ? 'Somar ganho extra' : 'Informar renda' }}
                </button>
              </div>

              <button
                type="button"
                class="shrink-0 text-right sm:mt-2 sm:text-left text-base sm:text-xl font-bold tracking-tight tabular-nums text-foreground hover:text-primary transition-colors"
                title="Adicionar ou revisar ganhos do mês"
                @click="incomeSheetOpen = true"
              >
                {{ formatCurrency(configuredIncome) }}
              </button>
            </div>

            <!-- 2. Contas -->
            <div class="flex items-center justify-between gap-3 p-3.5 sm:flex-col sm:items-start sm:justify-between sm:p-4">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs font-medium text-muted-foreground">Suas contas</span>
                  <Badge variant="secondary" class="px-1.5 py-0 text-[10px]">
                    {{ totalBillsCount }}
                  </Badge>
                </div>
                <span class="mt-0.5 block text-[11px] text-muted-foreground tabular-nums">
                  Restam {{ formatCurrency(afterBillsAmount) }}
                </span>
              </div>

              <div class="shrink-0 text-right sm:mt-2 sm:text-left text-base sm:text-xl font-bold tracking-tight tabular-nums text-foreground">
                {{ formatCurrency(totalMonthBills) }}
              </div>
            </div>

            <!-- 3. Quero guardar -->
            <button
              type="button"
              class="group flex w-full items-center justify-between gap-3 p-3.5 text-left transition-colors hover:bg-muted/30 sm:flex-col sm:items-start sm:justify-between sm:p-4"
              title="Definir ou editar meta de reserva do mês"
              @click="openPlanDrawer"
            >
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                    Quero guardar
                  </span>
                  <Badge
                    v-if="configuredSavings > 0"
                    :variant="isSavingsPaid ? 'success' : 'warning'"
                    class="px-1.5 py-0 text-[10px]"
                  >
                    {{ isSavingsPaid ? 'OK' : 'Meta' }}
                  </Badge>
                  <Pencil v-else class="h-3 w-3 text-muted-foreground opacity-60 group-hover:opacity-100 group-hover:text-primary" />
                </div>
                <span class="mt-0.5 block text-[11px] text-muted-foreground">
                  {{
                    configuredSavings > 0
                      ? isSavingsPaid
                        ? 'Já separado'
                        : 'Ajustar meta'
                      : 'Definir meta'
                  }}
                </span>
              </div>

              <div class="shrink-0 text-right sm:mt-2 sm:text-left text-base sm:text-xl font-bold tracking-tight tabular-nums text-primary">
                {{ formatCurrency(configuredSavings) }}
              </div>
            </button>
          </div>
        </div>
      </CardContent>

      <!-- Faixa discreta de Patrimônio Guardado -->
      <RouterLink
        v-if="myVaultAccounts.length > 0 || partnerSharedVaultAccounts.length > 0"
        to="/accounts"
        class="group flex items-center justify-between gap-2 border-t border-border/70 bg-emerald-500/5 px-4 py-2.5 text-xs transition-colors hover:bg-emerald-500/10 sm:px-5"
      >
        <div class="flex items-center gap-2 min-w-0">
          <PiggyBank class="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span class="font-medium text-muted-foreground group-hover:text-foreground transition-colors truncate">
            <span class="sm:hidden">Guardado ({{ myVaultAccounts.length }})</span>
            <span class="hidden sm:inline">
              Seu patrimônio guardado ({{ myVaultAccounts.length }} {{ myVaultAccounts.length === 1 ? 'reserva' : 'reservas' }})
            </span>
          </span>
        </div>

        <div class="flex items-center gap-2 sm:gap-3 shrink-0">
          <strong class="font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {{ formatCurrency(mySavedBalance) }}
          </strong>
          <span
            v-if="partnerSharedVaultAccounts.length > 0"
            class="hidden sm:inline-flex rounded-md border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground tabular-nums"
          >
            {{ partnerShortName }}: <strong class="text-foreground ml-1">{{ formatCurrency(partnerSharedSavedBalance) }}</strong>
          </span>
          <ChevronRight class="h-3.5 w-3.5 text-muted-foreground group-hover:translate-x-0.5 group-hover:text-emerald-600 transition-all" />
        </div>
      </RouterLink>
    </Card>

    <!-- Banner de Resumo quando o mês já foi conferido -->
    <Card
      v-if="endOfMonthLeftover != null"
      class="border-primary/30 bg-primary/5"
    >
      <CardContent class="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <Badge variant="success">Mês conferido</Badge>
            <span class="text-sm font-semibold text-foreground">
              Sobrou {{ formatCurrency(endOfMonthLeftover) }} do saldo livre!
            </span>
          </div>
          <p class="text-xs text-muted-foreground">
            Você gastou <strong>{{ formatCurrency(actualFreeSpent ?? 0) }}</strong> dos
            {{ formatCurrency(freeToSpendAmount) }} livres e guardou no total
            <strong class="text-primary">{{ formatCurrency(totalSavedInMonth ?? 0) }}</strong>
            ({{ formatCurrency(configuredSavings) }} da meta + {{ formatCurrency(endOfMonthLeftover) }} que sobrou).
          </p>
        </div>

        <Button variant="outline" size="xs" @click="openCheckinDrawer">
          Editar fechamento
        </Button>
      </CardContent>
    </Card>

    <div
      v-if="error"
      class="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-600 dark:text-red-400"
    >
      {{ error }}
    </div>

    <!-- 2. CONTROLE DE VISÃO (Individual vs Casal) + PROGRESSO INTEGRADO -->
    <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
      <div class="inline-flex items-center rounded-xl border border-border bg-card p-1 shadow-2xs">
        <button
          type="button"
          class="rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors"
          :class="
            scopeFilter === 'individual'
              ? 'bg-secondary text-foreground font-semibold shadow-2xs'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="scopeFilter = 'individual'"
        >
          Individual
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors"
          :class="
            scopeFilter === 'shared'
              ? 'bg-secondary text-foreground font-semibold shadow-2xs'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="scopeFilter = 'shared'"
        >
          <Users class="h-3.5 w-3.5 text-primary" />
          <span>Casal</span>
          <span
            v-if="sharedItemsCount > 0"
            class="rounded-full bg-muted px-1.5 py-0 text-[10px] font-semibold text-muted-foreground"
          >
            {{ sharedItemsCount }}
          </span>
        </button>
      </div>

      <!-- Direita: Quando em Individual mostra barra de progresso enxuta; quando em Casal mostra placar do casal -->
      <div
        v-if="scopeFilter === 'individual' && filteredTotalCount > 0"
        class="flex items-center gap-2 sm:gap-3 text-xs text-muted-foreground"
      >
        <span class="whitespace-nowrap">
          <strong class="text-foreground">{{ filteredPaidItems.length }}</strong>/<strong class="text-foreground sm:hidden">{{ filteredTotalCount }}</strong><span class="hidden sm:inline"> de <strong class="text-foreground">{{ filteredTotalCount }}</strong> quitadas</span>
          ({{ filteredProgressPercent }}%)
        </span>
        <Progress
          :model-value="filteredProgressPercent"
          class="h-2 w-16 sm:w-32"
          indicator-class="bg-emerald-600 dark:bg-emerald-500"
        />
      </div>

      <div
        v-else-if="scopeFilter === 'shared' && sharedTotalBills > 0"
        class="flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground"
      >
        <span>
          Total do casal: <strong class="tabular-nums text-foreground">{{ formatCurrency(sharedTotalBills) }}</strong>
        </span>
        <span
          v-if="hasPartner && (sharedPaidByMe > 0 || sharedPaidByPartner > 0)"
          class="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] tabular-nums"
        >
          Pago por {{ myShortName }}: <strong class="text-emerald-600 dark:text-emerald-400">{{ formatCurrency(sharedPaidByMe) }}</strong>
          · Pago por {{ partnerShortName }}: <strong class="text-emerald-600 dark:text-emerald-400">{{ formatCurrency(sharedPaidByPartner) }}</strong>
        </span>
      </div>
    </div>

    <!-- SELETOR MOBILE: FALTA PAGAR vs JÁ PAGUEI (enxuga rolagem no celular; na Web ficam lado a lado) -->
    <div class="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-card p-1 md:hidden">
      <button
        type="button"
        class="flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition-colors"
        :class="
          mobileBillsTab === 'pending'
            ? 'bg-primary text-primary-foreground shadow-2xs'
            : 'text-muted-foreground hover:text-foreground'
        "
        @click="mobileBillsTab = 'pending'"
      >
        <span>Falta Pagar</span>
        <span
          class="rounded-full px-1.5 py-0.5 text-[10px]"
          :class="
            mobileBillsTab === 'pending'
              ? 'bg-primary-foreground/20 text-primary-foreground'
              : 'bg-muted text-muted-foreground'
          "
        >
          {{ filteredPendingItems.length }}
        </span>
      </button>

      <button
        type="button"
        class="flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition-colors"
        :class="
          mobileBillsTab === 'paid'
            ? 'bg-primary text-primary-foreground shadow-2xs'
            : 'text-muted-foreground hover:text-foreground'
        "
        @click="mobileBillsTab = 'paid'"
      >
        <span>Já Paguei</span>
        <span
          class="rounded-full px-1.5 py-0.5 text-[10px]"
          :class="
            mobileBillsTab === 'paid'
              ? 'bg-primary-foreground/20 text-primary-foreground'
              : 'bg-muted text-muted-foreground'
          "
        >
          {{ filteredPaidItems.length }}
        </span>
      </button>
    </div>

    <!-- 3. GRADE PRINCIPAL WEB: FALTA PAGAR | JÁ PAGUEI -->
    <section class="grid grid-cols-1 gap-5 md:grid-cols-2">
      <!-- COLUNA 1: FALTA PAGAR -->
      <Card
        class="flex-col"
        :class="mobileBillsTab === 'pending' ? 'flex' : 'hidden md:flex'"
      >
        <CardHeader class="flex flex-row items-center justify-between border-b border-border py-3.5 px-5">
          <div class="flex items-center gap-2">
            <CardTitle class="text-sm font-semibold">Falta Pagar</CardTitle>
            <Skeleton v-if="loading && pendingItems.length === 0" class="h-5 w-6 rounded-full" />
            <Badge v-else :variant="filteredPendingItems.length > 0 ? 'warning' : 'secondary'">
              {{ filteredPendingItems.length }}
            </Badge>
          </div>
          <Skeleton v-if="loading && pendingItems.length === 0" class="h-5 w-24" />
          <span v-else class="text-sm font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            {{ formatCurrency(filteredPendingTotal) }}
          </span>
        </CardHeader>

        <CardContent class="flex-1 p-0">
          <ul
            v-if="loading && pendingItems.length === 0"
            class="divide-y divide-border"
            aria-label="Carregando contas pendentes"
          >
            <li
              v-for="n in 3"
              :key="n"
              class="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5 sm:py-3.5"
            >
              <div class="flex items-center gap-2">
                <Skeleton class="h-3.5 w-24 sm:w-32" />
                <Skeleton class="h-3.5 w-12 rounded-full" />
              </div>
              <div class="flex items-center gap-2">
                <Skeleton class="h-3.5 w-16 sm:w-20" />
                <Skeleton class="h-6 w-12 sm:h-7 sm:w-16 rounded-md" />
              </div>
            </li>
          </ul>

          <div
            v-else-if="filteredPendingItems.length === 0"
            class="flex flex-col items-center justify-center py-12 px-4 text-center"
          >
            <CheckCircle2 class="h-8 w-8 text-emerald-500/80 mb-2" />
            <p class="text-sm font-medium text-foreground">Tudo pago neste mês!</p>
            <p class="text-xs text-muted-foreground mt-0.5">
              Nenhuma conta pendente neste filtro.
            </p>
          </div>

          <ul v-else class="divide-y divide-border" role="list">
            <li
              v-for="item in filteredPendingItems"
              :key="item.id"
              class="group flex items-start justify-between gap-3 px-4 py-3.5 sm:items-center sm:px-5 hover:bg-muted/40 transition-colors"
              :class="item.kind === 'savings' ? 'bg-primary/5' : ''"
            >
              <div class="flex min-w-0 flex-1 items-start gap-2.5 overflow-hidden sm:items-center">
                <PiggyBank v-if="item.kind === 'savings'" class="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-primary" />
                <CreditCard v-else-if="item.kind === 'invoice'" class="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-muted-foreground" />
                <div class="min-w-0 flex-1 overflow-hidden">
                  <TruncatedText
                    :text="item.title"
                    class="text-sm font-medium text-foreground"
                  />

                  <div class="mt-1 flex flex-wrap items-center gap-1.5">
                    <Badge
                      v-if="scopeFilter === 'individual' && item.isShared"
                      variant="outline"
                      class="gap-1 text-[10px] px-1.5 py-0 font-normal shrink-0"
                    >
                      <Users class="h-2.5 w-2.5 text-primary" />
                      Casal
                    </Badge>
                    <Badge
                      v-if="item.dueDay && (item.status === 'overdue' || item.status === 'urgent')"
                      :variant="item.status === 'overdue' ? 'destructive' : 'warning'"
                      class="text-[10px] px-1.5 py-0 font-medium shrink-0"
                    >
                      {{ item.statusLabel }}
                    </Badge>
                    <TruncatedText
                      v-if="pendingSecondaryText(item)"
                      :text="pendingSecondaryText(item)"
                      class="text-[11px] text-muted-foreground"
                    />
                  </div>
                </div>
              </div>

              <div class="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-2">
                <button
                  type="button"
                  class="group/price inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sm font-semibold tabular-nums text-foreground transition-colors hover:bg-muted hover:text-primary"
                  title="Clique para ajustar o valor deste mês"
                  @click="openItemDrawer(item, 'edit')"
                >
                  <span>{{ formatCurrency(item.amount) }}</span>
                  <Pencil class="h-3 w-3 text-muted-foreground opacity-50 group-hover/price:opacity-100 group-hover/price:text-primary" />
                </button>

                <div class="flex items-center gap-1">
                  <Button
                    v-if="item.canMarkPaid"
                    variant="outline"
                    size="xs"
                    class="border-emerald-500/30 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                    :disabled="dashboardStore.isActionLoading(item.id)"
                    @click="handleMarkPaid(item)"
                  >
                    <Check class="h-3.5 w-3.5" />
                    <span>{{ item.kind === 'savings' ? 'Guardar' : 'Pagar' }}</span>
                  </Button>

                  <button
                    v-if="(item.kind === 'recurring' || item.kind === 'transaction' || item.kind === 'invoice') && isAddedByMe(item)"
                    type="button"
                    class="hidden sm:group-hover:inline-flex p-1 text-muted-foreground hover:text-red-500 transition-colors"
                    :title="item.kind === 'recurring' ? 'Pausar ou excluir conta fixa' : 'Excluir conta'"
                    @click="handleRemovePending(item)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </li>
          </ul>
        </CardContent>
      </Card>

      <!-- COLUNA 2: JÁ PAGUEI -->
      <Card
        class="flex-col"
        :class="mobileBillsTab === 'paid' ? 'flex' : 'hidden md:flex'"
      >
        <CardHeader class="flex flex-row items-center justify-between border-b border-border py-3.5 px-5">
          <div class="flex items-center gap-2">
            <CardTitle class="text-sm font-semibold">Já Paguei</CardTitle>
            <Skeleton v-if="loading && paidItems.length === 0" class="h-5 w-6 rounded-full" />
            <Badge v-else variant="success">
              {{ filteredPaidItems.length }}
            </Badge>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
              title="Registrar compra pontual já paga"
              @click="openAddDrawer('spot')"
            >
              <Plus class="h-3 w-3 text-primary" />
              <span>Avulso</span>
            </button>
          </div>
          <Skeleton v-if="loading && paidItems.length === 0" class="h-5 w-24" />
          <span v-else class="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {{ formatCurrency(filteredPaidTotal) }}
          </span>
        </CardHeader>

        <CardContent class="flex-1 p-0">
          <ul
            v-if="loading && paidItems.length === 0"
            class="divide-y divide-border"
            aria-label="Carregando contas pagas"
          >
            <li
              v-for="n in 2"
              :key="n"
              class="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5 sm:py-3.5"
            >
              <div class="flex items-center gap-2">
                <Skeleton class="h-3.5 w-3.5 rounded-full" />
                <div class="space-y-1">
                  <Skeleton class="h-3.5 w-24 sm:w-28" />
                  <Skeleton class="h-2.5 w-16 sm:w-20" />
                </div>
              </div>
              <div class="flex items-center gap-2">
                <Skeleton class="h-3.5 w-16 sm:w-20" />
                <Skeleton class="h-6 w-6 rounded-md" />
              </div>
            </li>
          </ul>

          <div
            v-else-if="filteredPaidItems.length === 0"
            class="flex flex-col items-center justify-center py-12 px-4 text-center"
          >
            <p class="text-sm font-medium text-muted-foreground">
              Nenhuma conta paga ainda
            </p>
            <p class="text-xs text-muted-foreground mt-0.5">
              Clique em "Pagar" nas contas ao lado conforme for quitando no mês.
            </p>
          </div>

          <ul v-else class="divide-y divide-border" role="list">
            <li
              v-for="item in filteredPaidItems"
              :key="item.id"
              class="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 hover:bg-muted/40 transition-colors"
              :class="item.kind === 'savings' ? 'bg-primary/5' : ''"
            >
              <div class="flex min-w-0 flex-1 items-start gap-2.5 overflow-hidden sm:items-center">
                <PiggyBank v-if="item.kind === 'savings'" class="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-primary" />
                <CheckCircle2 v-else class="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div class="min-w-0 flex-1 overflow-hidden">
                  <TruncatedText
                    :text="item.title"
                    class="text-sm font-medium text-foreground"
                  />

                  <div class="mt-1 flex flex-wrap items-center gap-1.5">
                    <Badge
                      v-if="item.kind === 'savings'"
                      variant="outline"
                      class="gap-1 text-[10px] px-1.5 py-0 font-normal border-primary/30 text-primary shrink-0"
                    >
                      Guardado
                    </Badge>
                    <Badge
                      v-else-if="isExternalPaidByMe(item)"
                      variant="warning"
                      class="gap-1 text-[10px] px-1.5 py-0 font-semibold shrink-0"
                    >
                      Pago externo
                    </Badge>
                    <Badge
                      v-else-if="scopeFilter === 'individual' && item.isShared"
                      variant="outline"
                      class="gap-1 text-[10px] px-1.5 py-0 font-normal shrink-0"
                    >
                      <Users class="h-2.5 w-2.5 text-primary" />
                      Casal
                    </Badge>
                    <Badge
                      v-if="item.kind === 'transaction' && item.categoryName"
                      variant="secondary"
                      class="text-[10px] px-1.5 py-0 font-medium shrink-0"
                    >
                      {{ item.categoryName }}
                    </Badge>
                    <TruncatedText
                      v-if="paidSecondaryText(item)"
                      :text="paidSecondaryText(item)"
                      class="text-[11px] text-muted-foreground"
                    />
                  </div>
                </div>
              </div>

              <div class="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
                <button
                  type="button"
                  class="group/price inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sm font-medium tabular-nums text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  title="Clique para ajustar o valor pago neste mês"
                  @click="openItemDrawer(item, 'edit')"
                >
                  <span>{{ formatCurrency(item.amount) }}</span>
                  <Pencil class="hidden sm:inline h-3 w-3 opacity-0 group-hover/price:opacity-100" />
                </button>

                <Button
                  v-if="item.canUnmarkPaid"
                  variant="ghost"
                  size="xs"
                  class="text-muted-foreground hover:text-foreground h-7 px-2"
                  title="Voltar para Falta Pagar"
                  :disabled="dashboardStore.isActionLoading(item.id)"
                  @click="handleUnmarkPaid(item)"
                >
                  <Undo2 class="h-3.5 w-3.5" />
                </Button>

                <Button
                  v-else-if="item.kind === 'transaction' && isAddedByMe(item)"
                  variant="ghost"
                  size="xs"
                  class="text-muted-foreground hover:text-destructive h-7 px-2"
                  title="Excluir compra pontual"
                  :disabled="dashboardStore.isActionLoading(item.id)"
                  @click="handleRemovePaidSpot(item)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          </ul>
        </CardContent>

        <!-- Rodapé discreto para destrinchar compras pontuais por categoria -->
        <RouterLink
          v-if="filteredSpotPaidItems.length > 0"
          to="/expenses"
          class="group flex items-center justify-between gap-2 border-t border-border/70 bg-muted/25 px-4 py-2.5 text-xs transition-colors hover:bg-muted/50 sm:px-5"
        >
          <span class="flex items-center gap-1.5 font-medium text-muted-foreground group-hover:text-foreground">
            <ShoppingBag class="h-3.5 w-3.5 text-primary" />
            <span>
              {{ filteredSpotPaidItems.length }}
              {{ filteredSpotPaidItems.length === 1 ? 'compra pontual' : 'compras pontuais' }}
              (<strong class="tabular-nums text-foreground">{{ formatCurrency(filteredSpotPaidTotal) }}</strong>)
            </span>
          </span>
          <span class="inline-flex items-center gap-1 font-semibold text-primary">
            <span>Destrinchar por categoria</span>
            <ChevronRight class="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </RouterLink>
      </Card>
    </section>

    <!-- ============================================================ -->
    <!-- DRAWER 1: COMPRA PONTUAL, CONTA FIXA, PARCELADO OU FATURA -->
    <!-- ============================================================ -->
    <Sheet
      v-model:open="addDrawerOpen"
      :title="
        addMode === 'spot'
          ? 'Registrar compra pontual'
          : addMode === 'debt'
            ? 'Cadastrar gasto parcelado'
            : 'Adicionar gasto ao mês'
      "
      :description="
        addMode === 'spot'
          ? 'Para gastos à vista que você já pagou (dinheiro, Pix ou débito) e já quer abater do saldo livre.'
          : addMode === 'debt'
            ? 'Ideal para IPTU, IPVA, seguro, boleto parcelado ou financiamento: aparece em Falta Pagar mês a mês até a última parcela.'
            : 'Cadastre uma conta mensal fixa ou a fatura do seu cartão de crédito.'
      "
    >
      <form class="space-y-4" @submit.prevent="submitNewBill">
        <!-- Seletor: Compra Pontual vs Conta Fixa vs Parcelado vs Fatura Cartão -->
        <div class="grid grid-cols-2 gap-1.5 rounded-xl bg-muted p-1 sm:grid-cols-4">
          <button
            type="button"
            class="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all"
            :class="
              addMode === 'spot'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="switchAddMode('spot')"
          >
            <ShoppingBag class="h-3.5 w-3.5 text-primary" />
            <span>Compra Pontual</span>
          </button>

          <button
            type="button"
            class="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all"
            :class="
              addMode === 'recurring'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="switchAddMode('recurring')"
          >
            <Repeat class="h-3.5 w-3.5" />
            <span>Conta Fixa</span>
          </button>

          <button
            type="button"
            class="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all"
            :class="
              addMode === 'debt'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="switchAddMode('debt')"
          >
            <Layers class="h-3.5 w-3.5 text-primary" />
            <span>Parcelado</span>
          </button>

          <button
            type="button"
            class="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all"
            :class="
              addMode === 'card_invoice'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="switchAddMode('card_invoice')"
          >
            <CreditCard class="h-3.5 w-3.5" />
            <span>Fatura Cartão</span>
          </button>
        </div>

        <!-- Sugestões de 1 toque para Compra Pontual -->
        <div v-if="addMode === 'spot'" class="space-y-1.5">
          <span class="block text-[11px] font-medium text-muted-foreground">
            Sugestões rápidas:
          </span>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="preset in QUICK_SPOT_PRESETS"
              :key="preset"
              type="button"
              class="rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors"
              :class="
                billName === preset
                  ? 'border-primary bg-primary/10 text-primary font-semibold'
                  : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
              "
              @click="billName = preset"
            >
              {{ preset }}
            </button>
          </div>
        </div>

        <!-- Sugestões de 1 toque para Gasto Parcelado (IPTU, IPVA, Seguro, etc.) -->
        <div v-if="addMode === 'debt'" class="space-y-1.5">
          <span class="block text-[11px] font-medium text-muted-foreground">
            Atalhos comuns (já preenche sugestão de parcelas):
          </span>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="preset in QUICK_INSTALLMENT_PRESETS"
              :key="preset.title"
              type="button"
              class="rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors"
              :class="
                billName === preset.title
                  ? 'border-primary bg-primary/10 text-primary font-semibold'
                  : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
              "
              @click="applyInstallmentPreset(preset)"
            >
              {{ preset.title }} ({{ preset.installments }}x)
            </button>
          </div>
        </div>

        <!-- Se for Fatura de Cartão: seleciona um cartão cadastrado (idempotente por cartão + mês) ou cria um novo -->
        <template v-if="addMode === 'card_invoice'">
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label class="text-xs font-medium text-foreground">
                Selecione o cartão
              </label>
              <RouterLink
                to="/cards"
                class="text-[11px] font-medium text-primary hover:underline"
                @click="addDrawerOpen = false"
              >
                Gerenciar cartões
              </RouterLink>
            </div>

            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="card in myCards"
                :key="card.id"
                type="button"
                class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all"
                :class="
                  selectedCardId === card.id
                    ? 'border-primary bg-primary/10 text-primary font-semibold'
                    : 'border-border bg-background text-foreground hover:border-primary/40'
                "
                @click="selectCardInDrawer(card.id)"
              >
                <CreditCard class="h-3.5 w-3.5 shrink-0" />
                <span>{{ card.name }}</span>
                <span class="text-[10px] text-muted-foreground">dia {{ card.dueDay }}</span>
              </button>

              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all"
                :class="
                  selectedCardId === 'new'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                    : 'border-dashed border-border bg-muted/30 text-muted-foreground hover:text-foreground'
                "
                @click="selectCardInDrawer('new')"
              >
                <Plus class="h-3.5 w-3.5" />
                <span>Novo cartão</span>
              </button>
            </div>

            <p
              v-if="selectedExistingCard?.monthInvoice"
              class="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-[11px] text-foreground tabular-nums"
            >
              Este cartão já possui fatura lançada em {{ periodLabel }} (<strong>{{ formatCurrency(selectedExistingCard.monthInvoice.amount) }}</strong>). Salvar agora vai apenas atualizar o valor sem duplicar.
            </p>
            <p
              v-else-if="selectedExistingCard?.analysisTotalAmount"
              class="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-300 tabular-nums"
            >
              Valor preenchido automaticamente com a análise desta fatura em {{ periodLabel }} (<strong>{{ formatCurrency(selectedExistingCard.analysisTotalAmount) }}</strong>).
            </p>
          </div>

          <div v-if="selectedCardId === 'new'" class="space-y-2">
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="preset in CARD_INVOICE_PRESETS"
                :key="preset"
                type="button"
                class="rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                :class="
                  billName === preset
                    ? 'border-primary bg-primary/10 text-primary font-semibold'
                    : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                "
                @click="billName = preset"
              >
                {{ preset }}
              </button>
            </div>

            <div class="space-y-1.5">
              <label class="text-xs font-medium text-foreground">Nome do cartão</label>
              <input
                v-model="billName"
                type="text"
                placeholder="Ex: Nubank, C6 Bank, Itaú..."
                required
                class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>
        </template>

        <div v-if="addMode !== 'card_invoice'" class="space-y-1.5">
          <label class="text-xs font-medium text-foreground">
            {{
              addMode === 'spot'
                ? 'O que você comprou?'
                : addMode === 'recurring'
                  ? 'Nome da conta mensal'
                  : 'O que está parcelado?'
            }}
          </label>
          <input
            v-model="billName"
            type="text"
            :placeholder="
              addMode === 'spot'
                ? 'Ex: Pão na padaria, Feira, Farmácia...'
                : addMode === 'recurring'
                  ? 'Ex: Luz, Internet, Condomínio, Aluguel...'
                  : 'Ex: IPTU, IPVA, Seguro, Geladeira, Financiamento...'
            "
            required
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-foreground">
              {{
                addMode === 'spot'
                  ? 'Valor pago'
                  : addMode === 'debt'
                    ? 'Valor de cada parcela'
                    : 'Valor no mês'
              }}
            </label>
            <CurrencyInput
              v-model="billAmount"
              :placeholder="addMode === 'spot' ? '15,00' : '180,00'"
              required
            />
          </div>

          <div v-if="addMode === 'spot'" class="space-y-1.5">
            <label class="text-xs font-medium text-foreground">
              Data da compra
            </label>
            <input
              v-model="spotDate"
              type="date"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div v-else class="space-y-1.5">
            <label class="text-xs font-medium text-foreground">
              Dia do vencimento
            </label>
            <input
              v-model.number="billDueDay"
              type="number"
              min="1"
              max="31"
              placeholder="Dia 10"
              class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <!-- Pergunta direta "É parcelado?" quando a pessoa está em Compra Pontual ou Conta Fixa -->
        <div
          v-if="addMode === 'spot' || addMode === 'recurring'"
          class="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/25 px-3 py-2"
        >
          <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Layers class="h-3.5 w-3.5 text-primary shrink-0" />
            <span>
              {{
                addMode === 'recurring'
                  ? 'Tem prazo para acabar (ex: IPTU em 10x)?'
                  : 'Essa compra foi dividida em parcelas?'
              }}
            </span>
          </span>
          <button
            type="button"
            class="shrink-0 rounded-lg border border-primary/35 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20"
            @click="switchAddMode('debt')"
          >
            Definir parcelas
          </button>
        </div>

        <!-- Bloco Completo de Parcelamento (quando addMode === 'debt') -->
        <div v-if="addMode === 'debt'" class="space-y-3.5 rounded-xl border border-primary/25 bg-primary/[0.04] p-3.5">
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label class="text-xs font-semibold text-foreground">
                Número de parcelas
              </label>
              <span class="text-[11px] text-muted-foreground">
                1ª parcela em {{ periodLabel }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="n in INSTALLMENT_COUNT_CHIPS"
                :key="n"
                type="button"
                class="rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors"
                :class="
                  Number(billInstallments) === n
                    ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                "
                @click="billInstallments = n"
              >
                {{ n }}x
              </button>

              <div class="ml-auto flex items-center gap-1.5">
                <span class="text-[11px] text-muted-foreground">Outro:</span>
                <input
                  v-model.number="billInstallments"
                  type="number"
                  min="1"
                  max="600"
                  placeholder="10"
                  required
                  class="flex h-8 w-20 rounded-lg border border-input bg-background px-2.5 text-center text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </div>
          </div>

          <!-- Resumo dinâmico das parcelas -->
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs">
            <span class="font-medium text-foreground">
              {{ Math.max(Number(billInstallments) || 1, 1) }}x
              <template v-if="Number(billAmount) > 0">
                de <strong class="tabular-nums text-primary">{{ formatCurrency(Number(billAmount)) }}</strong>
                <span class="text-muted-foreground">
                  (Total <span class="tabular-nums">{{ formatCurrency(installmentEstimatedTotal) }}</span>)
                </span>
              </template>
            </span>
            <span class="text-[11px] text-muted-foreground">
              Última em <strong class="text-foreground">{{ installmentEndMonthLabel }}</strong>
            </span>
          </div>

          <!-- Tipo do parcelamento em pílulas leves -->
          <div class="space-y-1.5">
            <label class="block text-[11px] font-medium text-muted-foreground">
              Categoria do parcelamento
            </label>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="cat in DEBT_CATEGORIES"
                :key="cat.value"
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all"
                :class="
                  billDebtCategory === cat.value
                    ? 'border-primary bg-primary/15 text-primary font-semibold'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                "
                @click="billDebtCategory = cat.value"
              >
                <component :is="cat.icon" class="h-3.5 w-3.5" />
                <span>{{ cat.shortLabel }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Seleção de Categoria nas Compras Pontuais -->
        <div v-if="addMode === 'spot' && expenseCategories.length > 0" class="space-y-2">
          <label class="text-xs font-medium text-foreground">
            Categoria do gasto
          </label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="cat in quickCategoryChips"
              :key="cat.id"
              type="button"
              class="rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
              :class="
                spotCategoryId === cat.id
                  ? 'border-primary bg-primary/15 text-primary font-semibold'
                  : 'border-border bg-muted/35 text-muted-foreground hover:text-foreground'
              "
              @click="spotCategoryId = cat.id; spotCategoryManual = true"
            >
              {{ cat.name }}
            </button>
          </div>
          <select
            v-model="spotCategoryId"
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            @change="spotCategoryManual = true"
          >
            <option value="">Escolher automaticamente ou todas as categorias...</option>
            <option v-for="cat in expenseCategories" :key="cat.id" :value="cat.id">
              {{ cat.name }}
            </option>
          </select>
        </div>

        <button
          type="button"
          class="flex h-10 w-full items-center justify-between rounded-lg border px-3 py-2 text-xs transition-colors"
          :class="
            billShared
              ? 'border-primary/40 bg-primary/10 text-foreground font-medium'
              : 'border-input bg-background text-muted-foreground'
          "
          @click="billShared = !billShared"
        >
          <span class="flex items-center gap-2">
            <Users class="h-4 w-4" :class="billShared ? 'text-primary' : 'text-muted-foreground'" />
            Conta compartilhada do casal
          </span>
          <span
            class="flex h-5 w-5 items-center justify-center rounded-full"
            :class="billShared ? 'bg-primary text-primary-foreground' : 'border border-muted-foreground/30'"
          >
            <Check v-if="billShared" class="h-3 w-3" />
          </span>
        </button>

        <div class="flex items-center justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" @click="addDrawerOpen = false">
            Cancelar
          </Button>
          <Button type="submit" :disabled="submitting">
            {{
              submitting
                ? 'Salvando...'
                : addMode === 'spot'
                  ? 'Registrar gasto pago'
                  : addMode === 'debt'
                    ? `Cadastrar ${Math.max(Number(billInstallments) || 1, 1)} parcelas`
                    : 'Salvar no mês'
            }}
          </Button>
        </div>
      </form>
    </Sheet>

    <!-- ============================================================ -->
    <!-- DRAWER 2: DEFINIR META DE RESERVA DO MÊS -->
    <!-- ============================================================ -->
    <Sheet
      v-model:open="planDrawerOpen"
      :title="`Meta de reserva de ${periodLabel}`"
      description="Defina quanto você quer separar neste mês antes do saldo livre."
    >
      <form class="space-y-5" @submit.prevent="handleSavePlan">
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-foreground">
            Quanto você quer guardar neste mês?
          </label>
          <CurrencyInput
            v-model="savingsInput"
            placeholder="Ex: 2.000,00"
          />
          <p class="text-[11px] text-muted-foreground">
            Esse valor entra na lista Falta Pagar como lembrete até você separar na sua reserva.
          </p>
        </div>

        <!-- Só exibe ajuste da renda base legada caso a pessoa já tenha um valor antigo salvo lá -->
        <div
          v-if="baseConfiguredIncome > 0 || Number(incomeInput) > 0"
          class="rounded-xl border border-border bg-muted/40 p-3.5 space-y-2"
        >
          <div class="flex items-center justify-between gap-2">
            <label class="text-xs font-medium text-foreground">
              Renda base fixa salva
            </label>
            <button
              type="button"
              class="text-[11px] font-medium text-red-500 hover:underline"
              @click="incomeInput = 0"
            >
              Zerar e usar só Novo ganho
            </button>
          </div>
          <CurrencyInput
            v-model="incomeInput"
            placeholder="0,00"
          />
          <p v-if="incomesEntriesTotal > 0" class="text-[11px] text-muted-foreground tabular-nums">
            Somada com {{ formatCurrency(incomesEntriesTotal) }} das suas entradas detalhadas deste mês.
          </p>
        </div>

        <div class="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4 space-y-1.5">
          <span class="text-xs font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
            Renda ({{ formatCurrency((Number(incomeInput) || 0) + incomesEntriesTotal) }}) menos contas ({{ formatCurrency(totalMonthBills) }}):
          </span>
          <div class="text-xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
            Livre pra gastar: {{ formatCurrency((Number(incomeInput) || 0) + incomesEntriesTotal - totalMonthBills - (Number(savingsInput) || 0)) }}
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" @click="planDrawerOpen = false">
            Cancelar
          </Button>
          <Button type="submit" :disabled="savingPlan">
            {{ savingPlan ? 'Salvando...' : 'Salvar meta' }}
          </Button>
        </div>
      </form>
    </Sheet>

    <!-- ============================================================ -->
    <!-- DRAWER 3: FECHAMENTO DO MÊS ("QUANTO AINDA TEM NA CONTA?") -->
    <!-- ============================================================ -->
    <Sheet
      v-model:open="checkinDrawerOpen"
      :title="`Fechamento de ${periodLabel}`"
      description="No fim do mês, informe quanto sobrou do saldo livre para fechar o balanço sem precisar anotar cada gasto."
    >
      <form class="space-y-5" @submit.prevent="handleSaveCheckin">
        <div class="rounded-xl border border-border bg-muted/40 p-4 space-y-2 text-xs">
          <div class="flex justify-between">
            <span class="text-muted-foreground">Renda do mês:</span>
            <strong class="text-foreground">{{ formatCurrency(configuredIncome) }}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-muted-foreground">Contas do mês:</span>
            <strong class="text-foreground">{{ formatCurrency(totalMonthBills) }}</strong>
          </div>
          <div class="flex justify-between">
            <span class="text-muted-foreground">Meta de guardar:</span>
            <strong class="text-primary">{{ formatCurrency(configuredSavings) }}</strong>
          </div>
          <div class="flex justify-between border-t border-border pt-2 text-sm">
            <span class="font-semibold text-foreground">Tinha livre pra gastar:</span>
            <strong class="text-emerald-600 dark:text-emerald-400">{{ formatCurrency(freeToSpendAmount) }}</strong>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-medium text-foreground">
            Quanto ainda sobrou na conta hoje?
          </label>
          <CurrencyInput
            v-model="leftoverInput"
            placeholder="Ex: 450,00"
            required
          />
          <p class="text-[11px] text-muted-foreground">
            Com esse valor, calculamos quanto vocês gastaram no livre e quanto guardaram no total.
          </p>
        </div>

        <div class="flex items-center justify-between gap-2 border-t border-border pt-4">
          <Button
            v-if="endOfMonthLeftover != null"
            type="button"
            variant="ghost"
            class="text-red-500 hover:text-red-600"
            :disabled="savingCheckin"
            @click="handleClearCheckin"
          >
            Reabrir mês
          </Button>
          <div class="ml-auto flex items-center gap-2">
            <Button type="button" variant="outline" @click="checkinDrawerOpen = false">
              Cancelar
            </Button>
            <Button type="submit" :disabled="savingCheckin">
              {{ savingCheckin ? 'Salvando...' : 'Confirmar fechamento' }}
            </Button>
          </div>
        </div>
      </form>
    </Sheet>

    <!-- ============================================================ -->
    <!-- DRAWER 4: CONFIRMAR VALOR AO PAGAR OU AJUSTAR VALOR SÓ DO MÊS -->
    <!-- ============================================================ -->
    <Sheet
      v-model:open="itemDrawerOpen"
      :title="
        itemDrawerMode === 'pay'
          ? `Pagar ${selectedItem?.title ?? 'conta'}`
          : selectedItem?.kind === 'transaction'
            ? `Editar ${selectedItem?.title ?? 'gasto'}`
            : `Valor de ${selectedItem?.title ?? 'conta'} em ${periodLabel}`
      "
      :description="
        itemDrawerMode === 'pay'
          ? 'Confirme o valor exato da fatura/boleto deste mês para dar baixa.'
          : selectedItem?.kind === 'transaction'
            ? 'Ajuste a descrição ou o valor deste lançamento no mês.'
            : 'Altere o valor apenas para este mês (os demais meses continuam com o valor base).'
      "
    >
      <form class="space-y-5" @submit.prevent="handleConfirmItemDrawer(false)">
        <div
          v-if="itemDrawerMode === 'edit' && selectedItem?.kind === 'transaction'"
          class="space-y-1.5"
        >
          <label class="text-xs font-medium text-foreground">
            Descrição
          </label>
          <input
            v-model="selectedItemTitle"
            type="text"
            maxlength="140"
            required
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div
          v-if="itemDrawerMode === 'edit' && selectedItem?.kind === 'transaction' && expenseCategories.length > 0"
          class="space-y-1.5"
        >
          <label class="text-xs font-medium text-foreground">
            Categoria
          </label>
          <select
            v-model="selectedItemCategoryId"
            class="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Sem categoria definida</option>
            <option v-for="cat in expenseCategories" :key="cat.id" :value="cat.id">
              {{ cat.name }}
            </option>
          </select>
        </div>

        <div class="space-y-1.5">
          <label class="text-xs font-medium text-foreground">
            Valor em {{ periodLabel }}
          </label>
          <CurrencyInput
            v-model="selectedItemAmount"
            placeholder="0,00"
            required
          />
          <p v-if="selectedItem?.kind !== 'transaction'" class="text-[11px] text-muted-foreground">
            Se a conta veio diferente neste mês (ex: Luz, Água), digite o valor real aqui sem afetar os outros meses.
          </p>
        </div>

        <!-- Se a conta for compartilhada (Casal) e houver par vinculado, permite registrar quem pagou -->
        <div
          v-if="selectedItem?.isShared && hasPartner && authStore.profile?.partner"
          class="space-y-2"
        >
          <label class="text-xs font-medium text-foreground">
            Quem pagou esta conta compartilhada?
          </label>
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              class="flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs transition-colors"
              :class="
                selectedPayerUserId === authStore.currentUserId
                  ? 'border-primary bg-primary/10 font-semibold text-foreground'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
              "
              @click="selectedPayerUserId = authStore.currentUserId || ''"
            >
              <Check v-if="selectedPayerUserId === authStore.currentUserId" class="h-3.5 w-3.5 text-primary" />
              <span>{{ myShortName }} (Você)</span>
            </button>

            <button
              type="button"
              class="flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs transition-colors"
              :class="
                selectedPayerUserId === authStore.profile.partner.id
                  ? 'border-primary bg-primary/10 font-semibold text-foreground'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
              "
              @click="selectedPayerUserId = authStore.profile.partner.id"
            >
              <Check v-if="selectedPayerUserId === authStore.profile.partner.id" class="h-3.5 w-3.5 text-primary" />
              <span>{{ partnerShortName }}</span>
            </button>
          </div>
        </div>

        <!-- Se for o item "Quero guardar", permite somar direto em um dos seus CDBs / Reservas -->
        <div
          v-if="selectedItem?.kind === 'savings' && myVaultAccounts.length > 0"
          class="space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5"
        >
          <label class="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <PiggyBank class="h-3.5 w-3.5" />
            <span>Em qual CDB / Reserva você guardou esse valor?</span>
          </label>
          <select
            v-model="selectedVaultAccountId"
            class="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">Apenas marcar como guardado (sem somar em conta)</option>
            <option v-for="acc in myVaultAccounts" :key="acc.id" :value="acc.id">
              {{ acc.name }} (Saldo atual: {{ formatCurrency(acc.balance) }})
            </option>
          </select>
          <p class="text-[11px] text-muted-foreground">
            O valor será somado automaticamente ao saldo do CDB escolhido ao confirmar.
          </p>
        </div>

        <div class="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" @click="itemDrawerOpen = false">
            Cancelar
          </Button>

          <Button
            v-if="itemDrawerMode === 'edit' && selectedItem && 'canMarkPaid' in selectedItem && selectedItem.canMarkPaid"
            type="button"
            variant="secondary"
            class="gap-1.5"
            :disabled="savingItemAction"
            @click="handleConfirmItemDrawer(true)"
          >
            <Check class="h-3.5 w-3.5" />
            <span>Salvar e já marcar como pago</span>
          </Button>

          <Button type="submit" class="gap-1.5" :disabled="savingItemAction">
            <Check v-if="itemDrawerMode === 'pay'" class="h-3.5 w-3.5" />
            <span>
              {{
                savingItemAction
                  ? 'Salvando...'
                  : itemDrawerMode === 'pay'
                    ? 'Confirmar pagamento'
                    : 'Salvar valor do mês'
              }}
            </span>
          </Button>
        </div>
      </form>
    </Sheet>

    <!-- ============================================================ -->
    <!-- DRAWER 5: ADICIONAR GANHO / ENTRADA RÁPIDA NO MÊS -->
    <!-- ============================================================ -->
    <IncomeEntrySheet
      v-model:open="incomeSheetOpen"
      :reference-month="referenceMonth"
      :period-label="periodLabel"
      @saved="handleIncomeSaved"
    />

    <!-- ============================================================ -->
    <!-- DRAWER 6: PAUSAR OU EXCLUIR CONTA FIXA -->
    <!-- ============================================================ -->
    <Sheet
      :open="recurringRemoveSheetOpen"
      :title="pendingRecurringToManage ? `O que fazer com ${pendingRecurringToManage.title}?` : 'Gerenciar conta fixa'"
      description="Escolha se deseja apenas pausar daqui em diante mantendo o histórico ou apagar de vez."
      @update:open="recurringRemoveSheetOpen = $event"
    >
      <div v-if="pendingRecurringToManage" class="space-y-3">
        <button
          type="button"
          class="flex w-full items-start gap-3.5 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4 text-left transition-colors hover:bg-emerald-500/10 disabled:opacity-50"
          :disabled="managingRecurringRemove"
          @click="handleDashboardPauseRecurring"
        >
          <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <PauseCircle class="h-5 w-5" />
          </div>
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-semibold text-foreground">
                Pausar conta fixa (manter histórico)
              </span>
              <Badge variant="success" class="text-[10px] px-1.5 py-0">
                Recomendado
              </Badge>
            </div>
            <p class="text-xs text-muted-foreground leading-relaxed">
              Deixa de cobrar em {{ periodLabel }} e nos próximos meses, mas preserva todos os pagamentos anteriores salvos no seu Histórico. Você pode retomar depois em Contas Fixas.
            </p>
          </div>
        </button>

        <button
          type="button"
          class="flex w-full items-start gap-3.5 rounded-xl border border-red-500/25 bg-red-500/5 p-4 text-left transition-colors hover:bg-red-500/10 disabled:opacity-50"
          :disabled="managingRecurringRemove"
          @click="handleDashboardDeleteRecurring"
        >
          <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-600 dark:text-red-400">
            <Trash2 class="h-5 w-5" />
          </div>
          <div class="space-y-1">
            <span class="text-sm font-semibold text-red-600 dark:text-red-400">
              Excluir permanentemente de tudo
            </span>
            <p class="text-xs text-muted-foreground leading-relaxed">
              Use apenas se cadastrou por engano: remove esta conta fixa e apaga também os pagamentos registrados nos meses passados.
            </p>
          </div>
        </button>

        <div class="flex justify-end pt-2">
          <Button variant="outline" size="sm" @click="recurringRemoveSheetOpen = false">
            Cancelar
          </Button>
        </div>
      </div>
    </Sheet>

    <!-- ============================================================ -->
    <!-- DRAWER 7: COMPARATIVO SEPARADO DO CASAL (SEM POLUIR A HOME) -->
    <!-- ============================================================ -->
    <Sheet
      v-if="hasPartner"
      :open="coupleDrawerOpen"
      :title="`Comparativo do Casal · ${periodLabel}`"
      description="Cada pessoa mantém sua renda, suas metas e seu saldo separados."
      @update:open="coupleDrawerOpen = $event"
    >
      <div class="space-y-4">
        <div
          v-if="!coupleShareOverview || !partnerOverview"
          class="rounded-xl border border-border bg-muted/30 p-4 text-center space-y-3"
        >
          <p class="text-sm font-semibold text-foreground">
            Visão compartilhada ainda desativada
          </p>
          <p class="text-xs text-muted-foreground">
            Ative abaixo para visualizar lado a lado o resumo mensal seu e de {{ partnerShortName }} sem misturar os saldos individuais.
          </p>
          <Button size="sm" :disabled="togglingCoupleOverview" @click="toggleCoupleOverview">
            <Users class="mr-1.5 h-4 w-4" />
            {{ togglingCoupleOverview ? 'Ativando...' : 'Habilitar visão do casal' }}
          </Button>
        </div>

        <template v-else>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <!-- Você -->
            <div class="rounded-xl border border-border bg-background p-3.5 space-y-2.5">
              <div class="flex items-center justify-between border-b border-border/60 pb-2">
                <span class="text-xs font-bold text-foreground">{{ myShortName }} (Você)</span>
                <Badge variant="outline" class="text-[10px] px-1.5 py-0">Individual</Badge>
              </div>
              <div class="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span class="text-[11px] text-muted-foreground block">Renda do mês</span>
                  <strong class="font-semibold tabular-nums text-foreground">{{ formatCurrency(configuredIncome) }}</strong>
                </div>
                <div>
                  <span class="text-[11px] text-muted-foreground block">Suas contas</span>
                  <strong class="font-semibold tabular-nums text-foreground">{{ formatCurrency(totalMonthBills) }}</strong>
                </div>
                <div>
                  <span class="text-[11px] text-muted-foreground block">Quero guardar</span>
                  <strong class="font-semibold tabular-nums text-primary">{{ formatCurrency(configuredSavings) }}</strong>
                </div>
                <div>
                  <span class="text-[11px] text-muted-foreground block">Livre no mês</span>
                  <strong
                    class="font-bold tabular-nums"
                    :class="freeToSpendAmount >= 0 ? 'text-emerald-600 dark:text-primary' : 'text-rose-600 dark:text-rose-400'"
                  >
                    {{ formatCurrency(freeToSpendAmount) }}
                  </strong>
                </div>
              </div>
              <div class="flex items-center justify-between border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                <span>Guardado em CDBs próprios</span>
                <strong class="tabular-nums text-foreground">{{ formatCurrency(mySavedBalance) }}</strong>
              </div>
            </div>

            <!-- Seu par -->
            <div class="rounded-xl border border-border bg-background p-3.5 space-y-2.5">
              <div class="flex items-center justify-between border-b border-border/60 pb-2">
                <span class="text-xs font-bold text-foreground">{{ partnerOverview.name }}</span>
                <Badge variant="secondary" class="text-[10px] px-1.5 py-0">Seu par</Badge>
              </div>
              <div class="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span class="text-[11px] text-muted-foreground block">Renda do mês</span>
                  <strong class="font-semibold tabular-nums text-foreground">{{ formatCurrency(partnerOverview.monthlyIncome) }}</strong>
                </div>
                <div>
                  <span class="text-[11px] text-muted-foreground block">Contas do mês</span>
                  <strong class="font-semibold tabular-nums text-foreground">{{ formatCurrency(partnerOverview.totalBillsShare) }}</strong>
                </div>
                <div>
                  <span class="text-[11px] text-muted-foreground block">Quero guardar</span>
                  <strong class="font-semibold tabular-nums text-primary">{{ formatCurrency(partnerOverview.savingsGoal) }}</strong>
                </div>
                <div>
                  <span class="text-[11px] text-muted-foreground block">Livre no mês</span>
                  <strong
                    class="font-bold tabular-nums"
                    :class="partnerOverview.freeBalance >= 0 ? 'text-emerald-600 dark:text-primary' : 'text-rose-600 dark:text-rose-400'"
                  >
                    {{ formatCurrency(partnerOverview.freeBalance) }}
                  </strong>
                </div>
              </div>
              <div class="flex items-center justify-between border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                <span>Guardado em CDBs próprios</span>
                <strong class="tabular-nums text-foreground">{{ formatCurrency(partnerOverview.savedInAccounts) }}</strong>
              </div>
            </div>
          </div>

          <div class="flex items-center justify-between border-t border-border pt-3">
            <button
              type="button"
              class="text-xs text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
              :disabled="togglingCoupleOverview"
              @click="toggleCoupleOverview"
            >
              Ocultar compartilhamento do resumo
            </button>
            <Button variant="outline" size="sm" @click="coupleDrawerOpen = false">
              Fechar
            </Button>
          </div>
        </template>
      </div>
    </Sheet>
  </div>
</template>

<style scoped>
/* Styled with Tailwind CSS */
</style>

