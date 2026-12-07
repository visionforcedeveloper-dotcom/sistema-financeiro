import { useState, useMemo, useCallback } from 'react'
import { useApi } from '../context/ApiContext'
import {
  formatCurrency, formatDate, todayISO,
  getCurrentMonth, isSameMonth, cn,
} from '../lib/utils'
import Modal from '../components/ui/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import EmptyState from '../components/EmptyState'
import {
  TrendingDown, Pencil, Trash2, Plus, Repeat, Check, RotateCcw,
  ArrowUpDown, ArrowUp, ArrowDown,
} from 'lucide-react'
import type { Transaction, TransactionStatus, RecurringPeriod } from '../types'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, TooltipProps,
} from 'recharts'
import { subMonths, format, startOfMonth, endOfMonth, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'

type SortField = 'description' | 'amount' | 'date' | 'status'
type SortDir = 'asc' | 'desc'

function SortIcon({ field, current, dir }: { field: SortField; current: SortField; dir: SortDir }) {
  if (field !== current) return <ArrowUpDown size={13} className="ml-1 opacity-30 inline" />
  return dir === 'asc'
    ? <ArrowUp size={13} className="ml-1 text-brand-500 inline" />
    : <ArrowDown size={13} className="ml-1 text-brand-500 inline" />
}

export default function Expenses() {
  const {
    transactions,
    recurringTransactions,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    markAsPaid,
    markAsUnpaid,
    addRecurring,
    updateRecurring,
    deleteRecurring,
  } = useApi()

  // getCategoryName não existe no useApi — retorna string vazia por enquanto
  const getCategoryName = (_id: string | null) => ''

  const [addOpen, setAddOpen] = useState(false)
  const [editTransaction, setEditTransaction] = useState<Transaction | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [sortField, setSortField] = useState<SortField>('date')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  const statusOrder = { overdue: 0, pending: 1, paid: 2 }

  const expenseTransactions = useMemo(() => {
    return transactions
      .filter((t) => t.type === 'expense')
      .slice()
      .sort((a, b) => {
        let cmp = 0
        if (sortField === 'description') {
          cmp = a.description.localeCompare(b.description, 'pt-BR')
        } else if (sortField === 'amount') {
          cmp = a.amount - b.amount
        } else if (sortField === 'date') {
          cmp = new Date(a.date).getTime() - new Date(b.date).getTime()
        } else if (sortField === 'status') {
          cmp = (statusOrder[a.status] ?? 1) - (statusOrder[b.status] ?? 1)
        }
        return sortDir === 'asc' ? cmp : -cmp
      })
  }, [transactions, sortField, sortDir])

  const { month, year } = getCurrentMonth()
  const totalExpenses = expenseTransactions
    .filter((t) => isSameMonth(t.date, month, year))
    .reduce((sum, t) => sum + t.amount, 0)
  const paid = expenseTransactions.filter((t) => t.status === 'paid').length
  const pending = expenseTransactions.filter((t) => t.status !== 'paid').length

  // ── Gráfico de linhas ──────────────────────────────────────────────────
  const [chartPeriod, setChartPeriod] = useState<3 | 6 | 12 | 'custom'>(6)
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')

  const chartData = useMemo(() => {
    let months: { m: number; y: number; label: string }[] = []

    if (chartPeriod === 'custom' && customStart && customEnd) {
      // Gera meses entre a data de início e fim
      const [sy, sm] = customStart.split('-').map(Number)
      const [ey, em] = customEnd.split('-').map(Number)
      let m = sm, y = sy
      while (y < ey || (y === ey && m <= em)) {
        const d = new Date(y, m - 1)
        months.push({ m, y, label: format(d, 'MMM/yy', { locale: ptBR }).replace('.', '') })
        m++
        if (m > 12) { m = 1; y++ }
        if (months.length > 60) break // segurança: max 5 anos
      }
    } else {
      const count = chartPeriod === 'custom' ? 6 : chartPeriod
      const today = new Date()
      // Conta a partir de hoje: mês atual é o último ponto
      months = Array.from({ length: count }, (_, i) => {
        const d = subMonths(today, count - 1 - i)
        return {
          m: d.getMonth() + 1,
          y: d.getFullYear(),
          label: format(d, 'MMM/yy', { locale: ptBR }).replace('.', ''),
        }
      })
    }

    return months.map(({ m, y, label }) => {
      const monthStart = new Date(y, m - 1, 1)
      const monthEnd = new Date(y, m - 1 + 1, 0) // último dia do mês
      const today = new Date()
      const isCurrentOrFuture = new Date(y, m - 1) >= new Date(today.getFullYear(), today.getMonth())

      // Lançamentos reais já registrados neste mês
      const realExpenses = transactions.filter((t) => {
        if (t.type !== 'expense') return false
        const parts = t.date.split('T')[0].split('-')
        return parseInt(parts[0]) === y && parseInt(parts[1]) === m
      })

      // Para meses futuros OU meses sem dados reais,
      // projeta as recorrentes que estarão ativas
      let projectedExpenses: { id: string; description: string; amount: number; date: string; status: string }[] = []

      if (isCurrentOrFuture || realExpenses.length === 0) {
        for (const rec of recurringTransactions) {
          if (rec.type !== 'expense') continue

          const recStart = new Date(rec.start_date)
          const recEnd = rec.end_date ? new Date(rec.end_date) : null

          // Recorrente ativa neste mês?
          const recStartMonth = new Date(recStart.getFullYear(), recStart.getMonth(), 1)
          if (recStartMonth > monthEnd) continue // começa depois deste mês
          if (recEnd && recEnd < monthStart) continue // já terminou antes deste mês

          // Evita duplicar com lançamento real já existente
          const alreadyReal = realExpenses.some(
            (t) => t.recurring_id === rec.id ||
              (t.description === rec.description && t.amount === rec.amount)
          )
          if (alreadyReal) continue

          const dueDay = Math.min(rec.due_day, new Date(y, m, 0).getDate()) // ajusta para meses curtos
          projectedExpenses.push({
            id: `proj-${rec.id}-${y}-${m}`,
            description: rec.description + (isCurrentOrFuture ? '' : ''),
            amount: rec.amount,
            date: `${y}-${String(m).padStart(2,'0')}-${String(dueDay).padStart(2,'0')}`,
            status: 'pending',
          })
        }
      }

      const allExpenses = [...realExpenses, ...projectedExpenses]
      const total = allExpenses.reduce((s, t) => s + t.amount, 0)
      const topItems = [...allExpenses].sort((a, b) => b.amount - a.amount).slice(0, 5)

      // Valor das recorrentes com data de término neste mês ou após
      const recurringWithEnd = recurringTransactions.filter((rec) => {
        if (rec.type !== 'expense' || !rec.end_date) return false
        const recEnd = new Date(rec.end_date)
        return recEnd >= monthStart && recEnd <= monthEnd
      })
      const endingThisMonth = recurringWithEnd.reduce((s, r) => s + r.amount, 0)

      // Valor das recorrentes sem data de fim ativas neste mês
      const recurringNoEnd = recurringTransactions.filter((rec) => {
        if (rec.type !== 'expense' || rec.end_date) return false
        const recStart = new Date(rec.start_date)
        return new Date(recStart.getFullYear(), recStart.getMonth()) <= monthEnd
      }).reduce((s, r) => s + r.amount, 0)

      return {
        month: label,
        total,
        items: topItems,
        isProjected: projectedExpenses.length > 0 && realExpenses.length === 0,
        endingThisMonth,
        recurringNoEnd,
      }
    })
  }, [transactions, recurringTransactions, chartPeriod, customStart, customEnd])

  const statusBadge = (status: TransactionStatus) => {
    if (status === 'paid') return <span className="badge-success">Pago</span>
    if (status === 'pending') return <span className="badge-warning">Pendente</span>
    return <span className="badge-danger">Vencido</span>
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto py-2 lg:py-6">

      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Despesas</h1>
        <button onClick={() => setAddOpen(true)} className="btn-danger text-sm">
          <Plus size={16} /> Nova despesa
        </button>
      </div>

      {/* ── Gráfico de linhas ── */}
      <div className="card">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h3 className="font-semibold text-base">Evolução das Despesas</h3>
          <div className="flex gap-1 flex-wrap">
            {([3, 6, 12] as const).map((p) => (
              <button
                key={p}
                onClick={() => setChartPeriod(p)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-sm font-medium transition-all',
                  chartPeriod === p
                    ? 'bg-red-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700',
                )}
              >
                {p}m
              </button>
            ))}
            <button
              onClick={() => setChartPeriod('custom')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-sm font-medium transition-all',
                chartPeriod === 'custom'
                  ? 'bg-red-600 text-white'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700',
              )}
            >
              Personalizado
            </button>
          </div>
        </div>

        {/* Seletor de período personalizado */}
        {chartPeriod === 'custom' && (
          <div className="flex gap-3 mb-4 flex-wrap">
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">De</label>
              <input
                type="month"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="input py-1.5 text-sm w-36"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">Até</label>
              <input
                type="month"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="input py-1.5 text-sm w-36"
              />
            </div>
            {customStart && customEnd && (
              <p className="text-xs text-gray-400 self-center">
                {chartData.length} meses
              </p>
            )}
          </div>
        )}

        {chartData.length === 0 ? (
          <div className="flex items-center justify-center h-48 text-sm text-gray-400">
            Selecione um período válido
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-gray-100 dark:stroke-gray-800" />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
              <YAxis
                tick={{ fontSize: 11 }}
                tickFormatter={(v) => v === 0 ? 'R$0' : `R$${(v / 1000).toFixed(1)}k`}
                domain={[0, 'auto']}
                allowDataOverflow={false}
              />
              <Tooltip content={<ExpenseTooltip />} />
              <Line
                type="monotone"
                dataKey="total"
                name="Despesas"
                stroke="#dc2626"
                strokeWidth={2.5}
                dot={(props) => {
                  const { cx, cy, payload } = props
                  return (
                    <circle
                      key={`dot-${cx}-${cy}`}
                      cx={cx} cy={cy} r={4}
                      fill={payload.isProjected ? '#f97316' : '#dc2626'}
                      stroke={payload.isProjected ? '#fff' : 'none'}
                      strokeWidth={payload.isProjected ? 1.5 : 0}
                    />
                  )
                }}
                activeDot={{ r: 7, fill: '#dc2626', strokeWidth: 2, stroke: '#fff' }}
              />
              <Line
                type="monotone"
                dataKey="recurringNoEnd"
                name="Sem fim"
                stroke="#6366f1"
                strokeWidth={2}
                strokeDasharray="6 3"
                dot={{ r: 3, fill: '#6366f1', strokeWidth: 0 }}
                activeDot={{ r: 5, fill: '#6366f1', stroke: '#fff', strokeWidth: 2 }}
              />
              <Line
                type="monotone"
                dataKey="endingThisMonth"
                name="Encerra"
                stroke="#f59e0b"
                strokeWidth={2}
                strokeDasharray="3 3"
                dot={(props) => {
                  const { cx, cy, payload } = props
                  if (!payload.endingThisMonth) return <g key={`dot-end-${cx}`} />
                  return (
                    <g key={`dot-end-${cx}-${cy}`}>
                      <circle cx={cx} cy={cy} r={6} fill="#f59e0b" stroke="#fff" strokeWidth={2} />
                      <text x={cx} y={cy - 10} textAnchor="middle" fontSize={9} fill="#f59e0b">fim</text>
                    </g>
                  )
                }}
                activeDot={{ r: 5, fill: '#f59e0b', stroke: '#fff', strokeWidth: 2 }}
              />
            </LineChart>          </ResponsiveContainer>
        )}
        {/* Legenda */}
        <div className="flex gap-4 mt-3 text-xs text-gray-500 dark:text-gray-400 flex-wrap">
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-red-600" />
            <span>Real</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-orange-500 border-2 border-white dark:border-gray-900" />
            <span>Previsão</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-5 h-0.5 bg-indigo-500" style={{ borderTop: '2px dashed #6366f1' }} />
            <span>Recorrentes sem fim</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-5 h-0.5" style={{ borderTop: '2px dashed #f59e0b' }} />
            <span>🔔 Encerra neste mês</span>
          </div>
        </div>

        {/* Resumo de recorrentes */}
        {recurringTransactions.filter(r => r.type === 'expense').length > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">Recorrentes ativos</p>
            <div className="flex flex-wrap gap-2">
              {recurringTransactions.filter(r => r.type === 'expense').map(rec => (
                <div key={rec.id} className={cn(
                  'flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs border',
                  rec.end_date
                    ? 'border-yellow-500/30 bg-yellow-500/5 text-yellow-600 dark:text-yellow-400'
                    : 'border-indigo-500/30 bg-indigo-500/5 text-indigo-600 dark:text-indigo-400',
                )}>
                  <span className="font-medium">{rec.description}</span>
                  <span>{formatCurrency(rec.amount)}</span>
                  {rec.end_date
                    ? <span className="text-yellow-500">· até {formatDate(rec.end_date)}</span>
                    : <span className="text-indigo-400">· sem fim</span>
                  }
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="stat-card">
          <span className="stat-label">Total do mês</span>
          <span className="stat-value text-red-600 dark:text-red-400">{formatCurrency(totalExpenses)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Pagas</span>
          <span className="stat-value text-green-600 dark:text-green-400">{paid}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Pendentes</span>
          <span className="stat-value text-yellow-600 dark:text-yellow-400">{pending}</span>
        </div>
      </div>

      {/* Tabela */}
      {expenseTransactions.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<TrendingDown size={32} />}
            title="Nenhuma despesa"
            message="Adicione suas despesas aqui."
            action={<button onClick={() => setAddOpen(true)} className="btn-danger"><Plus size={16} /> Nova despesa</button>}
          />
        </div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-800 text-gray-500 dark:text-gray-400">
                <th
                  className="text-left font-medium px-4 py-3 cursor-pointer hover:text-gray-700 dark:hover:text-gray-200 select-none"
                  onClick={() => handleSort('description')}
                >
                  Descrição <SortIcon field="description" current={sortField} dir={sortDir} />
                </th>
                <th
                  className="text-right font-medium px-4 py-3 cursor-pointer hover:text-gray-700 dark:hover:text-gray-200 select-none"
                  onClick={() => handleSort('amount')}
                >
                  Valor <SortIcon field="amount" current={sortField} dir={sortDir} />
                </th>
                <th
                  className="text-left font-medium px-4 py-3 hidden sm:table-cell cursor-pointer hover:text-gray-700 dark:hover:text-gray-200 select-none"
                  onClick={() => handleSort('date')}
                >
                  Vencimento <SortIcon field="date" current={sortField} dir={sortDir} />
                </th>
                <th className="text-left font-medium px-4 py-3 hidden md:table-cell text-gray-500 dark:text-gray-400">
                  Término
                </th>
                <th
                  className="text-center font-medium px-4 py-3 cursor-pointer hover:text-gray-700 dark:hover:text-gray-200 select-none"
                  onClick={() => handleSort('status')}
                >
                  Status <SortIcon field="status" current={sortField} dir={sortDir} />
                </th>
                <th className="text-right font-medium px-4 py-3">Ações</th>
              </tr>
            </thead>
            <tbody>
              {expenseTransactions.map((t) => (
                <tr key={t.id} className="table-row">
                  <td className="px-4 py-3 font-medium">
                    <div>
                      {t.description}
                      {t.installment_total && (
                        <span className="text-xs text-gray-400 ml-1">({t.installment_number}/{t.installment_total})</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-red-600 dark:text-red-400">
                    -{formatCurrency(t.amount)}
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell text-gray-600 dark:text-gray-400">
                    {formatDate(t.date)}
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell text-gray-500 dark:text-gray-400 text-sm">
                    {(() => {
                      if (!t.recurring_id && !t.description) return <span className="text-gray-300 dark:text-gray-700">—</span>
                      const rec = recurringTransactions.find(
                        (r) => r.id === t.recurring_id ||
                          (r.type === t.type && r.description === t.description && r.amount === t.amount)
                      )
                      if (!rec) return <span className="text-gray-300 dark:text-gray-700">—</span>
                      if (!rec.end_date) return (
                        <span className="text-xs text-purple-500 dark:text-purple-400 flex items-center gap-1">
                          <Repeat size={11} /> Sem fim
                        </span>
                      )
                      return (
                        <span className="text-xs text-orange-500 dark:text-orange-400">
                          até {formatDate(rec.end_date)}
                        </span>
                      )
                    })()}
                  </td>
                  <td className="px-4 py-3 text-center">{statusBadge(t.status)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {t.status !== 'paid' ? (
                        <button
                          onClick={() => markAsPaid(t.id)}
                          className="px-2.5 py-1 rounded-lg text-xs font-medium bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/40 transition-all flex items-center gap-1"
                          title="Marcar como paga"
                        >
                          <Check size={13} /> Pagar
                        </button>
                      ) : (
                        <button
                          onClick={() => markAsUnpaid(t.id)}
                          className="px-2.5 py-1 rounded-lg text-xs font-medium bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-300 hover:bg-yellow-100 dark:hover:bg-yellow-900/40 transition-all flex items-center gap-1"
                          title="Marcar como pendente"
                        >
                          <RotateCcw size={13} /> Reverter
                        </button>
                      )}
                      <button onClick={() => setEditTransaction(t)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500" title="Editar">
                        <Pencil size={16} />
                      </button>
                      <button onClick={() => setDeleteId(t.id)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-red-500" title="Excluir">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Modal */}
      {addOpen && (
        <ExpenseFormModal
          recurringTransactions={recurringTransactions}
          onClose={() => setAddOpen(false)}
          onSave={async (data, recurringData) => {
            let recurringId: string | null = null
            if (recurringData) {
              const rec = await addRecurring(recurringData)
              recurringId = rec?.id ?? null
            }
            await addTransaction({ ...data, type: 'expense', recurring_id: recurringId })
            setAddOpen(false)
          }}
        />
      )}

      {editTransaction && (
        <ExpenseFormModal
          transaction={editTransaction}
          recurringTransactions={recurringTransactions}
          onClose={() => setEditTransaction(null)}
          onSave={async (data, recurringData, existingRecurringId) => {
            await updateTransaction(editTransaction.id, data)
            if (recurringData) {
              if (existingRecurringId) {
                await updateRecurring(existingRecurringId, recurringData)
              } else {
                await addRecurring(recurringData)
              }
            }
            setEditTransaction(null)
          }}
        />
      )}

      <ConfirmDialog
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={async () => {
          if (!deleteId) return
          const tx = transactions.find((t) => t.id === deleteId)
          if (tx) {
            const linked = tx.recurring_id
              ? recurringTransactions.find((r) => r.id === tx.recurring_id)
              : recurringTransactions.find(
                  (r) => r.type === tx.type && r.description === tx.description && r.amount === tx.amount,
                )
            if (linked) await deleteRecurring(linked.id)
          }
          await deleteTransaction(deleteId)
        }}
        title="Excluir despesa"
        message="Tem certeza que deseja excluir esta despesa? Se for recorrente, será removida permanentemente."
        confirmLabel="Excluir"
      />
    </div>
  )
}

// ── Tooltip personalizado do gráfico ─────────────────────────────────────
function ExpenseTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (!active || !payload || !payload.length) return null
  const data = payload[0].payload as {
    month: string
    total: number
    items: { id: string; description: string; amount: number }[]
    isProjected?: boolean
  }

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg p-3 min-w-[200px] max-w-[260px]">
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
          {data.month}
        </p>
        {data.isProjected && (
          <span className="text-[9px] bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400 px-1.5 py-0.5 rounded-full font-medium">
            previsão
          </span>
        )}
      </div>
      <p className="text-lg font-bold text-red-600 dark:text-red-400 mb-2">
        {formatCurrency(data.total)}
      </p>
      {data.items.length > 0 && (
        <div className="space-y-1 border-t border-gray-100 dark:border-gray-800 pt-2">
          <p className="text-[10px] text-gray-400 uppercase tracking-wide mb-1">
            {data.isProjected ? 'Despesas previstas' : 'Maiores despesas'}
          </p>
          {data.items.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-gray-700 dark:text-gray-300 truncate">{item.description}</span>
              <span className="font-semibold text-red-600 dark:text-red-400 shrink-0">
                {formatCurrency(item.amount)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Modal de despesa simplificado ─────────────────────────────────────────
interface FormProps {
  transaction?: Transaction
  recurringTransactions?: import('../types').RecurringTransaction[]
  onClose: () => void
  onSave: (
    data: Partial<Transaction>,
    recurringData?: Partial<import('../types').RecurringTransaction>,
    existingRecurringId?: string,
  ) => Promise<void>
}

function ExpenseFormModal({ transaction, recurringTransactions = [], onClose, onSave }: FormProps) {
  const linkedRecurring = transaction
    ? (transaction.recurring_id
        ? recurringTransactions.find((r) => r.id === transaction.recurring_id)
        : recurringTransactions.find(
            (r) => r.type === 'expense' && r.description === transaction.description && r.amount === transaction.amount,
          ))
    : undefined

  const [description, setDescription] = useState(transaction?.description || '')
  const [amount, setAmount] = useState(transaction ? String(transaction.amount) : '')
  const [date, setDate] = useState(transaction?.date || todayISO())
  const [status, setStatus] = useState<TransactionStatus>(transaction?.status || 'pending')

  // Recorrência
  const [isRecurring, setIsRecurring] = useState(!!linkedRecurring)
  const [recurringPeriod, setRecurringPeriod] = useState<RecurringPeriod>(
    (linkedRecurring?.period as RecurringPeriod) || 'monthly',
  )
  // Dia do vencimento mensal — usa o due_day do recorrente se existir, senão extrai da data
  const [dueDay, setDueDay] = useState(
    linkedRecurring?.due_day
      ? String(linkedRecurring.due_day)
      : String(new Date(transaction?.date || todayISO()).getDate()),
  )
  const [recurringEndDate, setRecurringEndDate] = useState(linkedRecurring?.end_date || '')

  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    if (!description || !amount) return
    setSaving(true)
    try {
      const dueDayInt = Math.max(1, Math.min(31, parseInt(dueDay) || 1))

      // Para transação: usa a data informada
      const txData: Partial<Transaction> = {
        description,
        amount: parseFloat(amount),
        date,
        category_id: null,
        account_id: null,
        credit_card_id: null,
        payment_method: null,
        status,
        payment_date: status === 'paid' ? todayISO() : null,
        observation: null,
      }

      const recurringData: Partial<import('../types').RecurringTransaction> | undefined = isRecurring ? {
        description,
        amount: parseFloat(amount),
        type: 'expense',
        period: recurringPeriod,
        due_day: dueDayInt,
        start_date: linkedRecurring?.start_date || date,
        end_date: recurringEndDate || null,
        category_id: null,
        account_id: null,
      } : undefined

      await onSave(txData, recurringData, linkedRecurring?.id)
    } catch (err) {
      alert('Erro: ' + (err instanceof Error ? err.message : 'desconhecido'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={true} onClose={onClose} title={transaction ? 'Editar Despesa' : 'Nova Despesa'} size="md">
      <div className="space-y-4">

        <div>
          <label className="label">Descrição</label>
          <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex: Aluguel" className="input" autoFocus />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Valor (R$)</label>
            <input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" className="input" />
          </div>
          <div>
            <label className="label">Data do lançamento</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" />
          </div>
        </div>

        {/* ── Toggle Recorrente ── */}
        <div className={cn(
          'rounded-xl border-2 transition-all overflow-hidden',
          isRecurring ? 'border-purple-300 dark:border-purple-700' : 'border-gray-200 dark:border-gray-700',
        )}>
          <button
            type="button"
            onClick={() => setIsRecurring(!isRecurring)}
            className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
          >
            <div className="flex items-center gap-2.5">
              <div className={cn(
                'w-8 h-8 rounded-lg flex items-center justify-center transition-colors',
                isRecurring ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400' : 'bg-gray-100 dark:bg-gray-800 text-gray-400',
              )}>
                <Repeat size={16} />
              </div>
              <div className="text-left">
                <p className="text-sm font-medium">Repetir automaticamente</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {isRecurring ? 'Repete todo mês — status reseta para Pendente no início do mês' : 'Lançamento único'}
                </p>
              </div>
            </div>
            <div className={cn(
              'relative w-11 h-6 rounded-full transition-colors shrink-0',
              isRecurring ? 'bg-purple-500' : 'bg-gray-300 dark:bg-gray-600',
            )}>
              <div className={cn(
                'absolute top-1 w-4 h-4 rounded-full bg-white transition-transform',
                isRecurring ? 'translate-x-6' : 'translate-x-1',
              )} />
            </div>
          </button>

          {isRecurring && (
            <div className="px-4 pb-4 pt-1 space-y-3 bg-purple-50/50 dark:bg-purple-900/10 border-t border-purple-200 dark:border-purple-800">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Periodicidade</label>
                  <select value={recurringPeriod} onChange={(e) => setRecurringPeriod(e.target.value as RecurringPeriod)} className="input">
                    <option value="monthly">Mensal</option>
                    <option value="weekly">Semanal</option>
                    <option value="annual">Anual</option>
                  </select>
                </div>
                <div>
                  <label className="label">Dia do vencimento</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    className="input"
                    placeholder="Ex: 10"
                  />
                  <p className="text-xs text-gray-400 mt-1">Todo dia {dueDay} do mês</p>
                </div>
              </div>
              <div>
                <label className="label">
                  Data final <span className="text-xs text-gray-400 font-normal">(quando para de se repetir)</span>
                </label>
                <input type="date" value={recurringEndDate} onChange={(e) => setRecurringEndDate(e.target.value)} className="input" />
                {recurringEndDate && (
                  <button type="button" onClick={() => setRecurringEndDate('')} className="text-xs text-gray-400 hover:text-red-500 mt-1">
                    Remover data final
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="label">Status</label>
          <select value={status} onChange={(e) => setStatus(e.target.value as TransactionStatus)} className="input">
            <option value="pending">Pendente</option>
            <option value="paid">Pago</option>
          </select>
        </div>

        <div className="flex gap-2">
          <button onClick={onClose} className="btn-secondary flex-1">Cancelar</button>
          <button onClick={handleSave} disabled={saving || !description || !amount} className="btn-danger flex-1">
            {saving ? 'Salvando...' : isRecurring ? (linkedRecurring ? 'Salvar alterações' : 'Salvar e repetir') : 'Salvar'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
