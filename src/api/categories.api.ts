import { request } from './client'

export interface CategoryItem {
  id: string
  name: string
  type: 'expense' | 'income'
  userId?: string | null
}

export const FEATURED_EXPENSE_CATEGORY_NAMES = [
  'Alimentação',
  'Supermercado',
  'Restaurantes',
  'Delivery',
  'Farmácia',
  'Transporte',
  'Combustível',
  'Lazer',
  'Compras',
  'Casa',
  'Pets',
  'Outros',
]

const CATEGORY_TEXT_HINTS: Array<{ categoryName: string; keywords: string[] }> = [
  {
    categoryName: 'Alimentação',
    keywords: ['pão', 'pao', 'padaria', 'lanche', 'café', 'cafe', 'açaí', 'acai', 'sorvete', 'doce', 'bolo'],
  },
  {
    categoryName: 'Restaurantes',
    keywords: ['almoço', 'almoco', 'jantar', 'restaurante', 'rodízio', 'rodizio', 'bar', 'churrasco'],
  },
  {
    categoryName: 'Delivery',
    keywords: ['ifood', 'entrega', 'delivery', 'pizza', 'hambúrguer', 'hamburguer', 'sushi'],
  },
  {
    categoryName: 'Supermercado',
    keywords: ['mercado', 'supermercado', 'feira', 'açougue', 'acougue', 'hortifruti', 'sacolão'],
  },
  {
    categoryName: 'Farmácia',
    keywords: ['farmácia', 'farmacia', 'remédio', 'remedio', 'drogaria', 'vitamina'],
  },
  {
    categoryName: 'Transporte',
    keywords: ['uber', '99', 'táxi', 'taxi', 'transporte', 'pedágio', 'pedagio', 'estacionamento', 'metrô', 'metro', 'ônibus', 'onibus'],
  },
  {
    categoryName: 'Combustível',
    keywords: ['gasolina', 'etanol', 'combustível', 'combustivel', 'posto', 'abastecimento'],
  },
  {
    categoryName: 'Lazer',
    keywords: ['lazer', 'cinema', 'ingresso', 'passeio', 'show', 'jogo'],
  },
  {
    categoryName: 'Pets',
    keywords: ['pet', 'ração', 'racao', 'veterinário', 'veterinario', 'banho e tosa'],
  },
  {
    categoryName: 'Casa',
    keywords: ['casa', 'limpeza', 'ferramenta', 'lâmpada', 'lampada', 'manutenção'],
  },
]

export function inferExpenseCategoryFromText(
  categories: CategoryItem[],
  rawText: string,
): string | null {
  const lower = rawText.toLowerCase().trim()
  if (!lower || categories.length === 0) return null
  for (const rule of CATEGORY_TEXT_HINTS) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      const match = categories.find(
        (c) => c.name.toLowerCase() === rule.categoryName.toLowerCase(),
      )
      if (match) return match.id
    }
  }
  return null
}

export function sortExpenseCategoriesForPicker(categories: CategoryItem[]): CategoryItem[] {
  const rankMap = new Map(
    FEATURED_EXPENSE_CATEGORY_NAMES.map((name, idx) => [name.toLowerCase(), idx]),
  )
  return [...categories].sort((a, b) => {
    const ra = rankMap.get(a.name.toLowerCase()) ?? 999
    const rb = rankMap.get(b.name.toLowerCase()) ?? 999
    if (ra !== rb) return ra - rb
    return a.name.localeCompare(b.name, 'pt-BR')
  })
}

export const categoriesApi = {
  list(type?: 'expense' | 'income'): Promise<CategoryItem[]> {
    const qs = type ? `?type=${encodeURIComponent(type)}` : ''
    return request<CategoryItem[]>(`/categories${qs}`)
  },

  create(payload: { name: string; type: 'expense' | 'income' }): Promise<CategoryItem> {
    return request<CategoryItem>('/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
}
