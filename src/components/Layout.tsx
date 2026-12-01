import { useState, ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  TrendingUp,
  TrendingDown,
  Moon,
  Sun,
  Menu,
  X,
  LogOut,
  ChevronRight,
  BarChart2,
} from 'lucide-react'
import { useTheme } from '../context/ThemeContext'
import { useAuth } from '../context/AuthContext'
import { cn } from '../lib/utils'

const navItems = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/income', label: 'Receitas', icon: TrendingUp },
  { path: '/expenses', label: 'Despesas', icon: TrendingDown },
]

interface LayoutProps {
  children: ReactNode
  onQuickAdd: () => void
}

export default function Layout({ children, onQuickAdd }: LayoutProps) {
  const { theme, toggleTheme } = useTheme()
  const { user, logout } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)

  const initials = user?.name
    ? user.name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()
    : 'FP'

  return (
    <div className="flex min-h-screen bg-[#0f1117]">

      {/* ── Desktop Sidebar ── */}
      <aside className="hidden lg:flex w-64 flex-col fixed h-full"
        style={{ background: 'linear-gradient(180deg, #0d1f1a 0%, #0a1a15 100%)' }}>

        {/* Logo */}
        <div className="flex items-center gap-3 px-6 py-6">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-900/50">
            <BarChart2 size={20} className="text-white" />
          </div>
          <span className="font-bold text-lg tracking-tight text-white">FinancePro</span>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-4 py-2 space-y-1">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all',
                  isActive
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'text-gray-400 hover:bg-white/5 hover:text-white',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon size={18} className={isActive ? 'text-emerald-400' : ''} />
                  <span className="flex-1">{item.label}</span>
                  {isActive && <ChevronRight size={14} className="text-emerald-400" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Footer */}
        <div className="p-4 border-t border-white/10 space-y-1">
          <button
            onClick={toggleTheme}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium text-gray-400 hover:bg-white/5 hover:text-white transition-all"
          >
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            {theme === 'light' ? 'Modo escuro' : 'Modo claro'}
          </button>

          {/* User + logout */}
          {user && (
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl hover:bg-white/5 transition-all group cursor-pointer"
              onClick={logout}
            >
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                {initials}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">{user.name}</p>
                <p className="text-xs text-gray-400 truncate">{user.email}</p>
              </div>
              <LogOut size={14} className="text-gray-500 group-hover:text-red-400 transition-colors shrink-0" />
            </div>
          )}
        </div>
      </aside>

      {/* ── Mobile Header ── */}
      <header className="lg:hidden fixed top-0 left-0 right-0 z-30 px-4 h-14 flex items-center justify-between"
        style={{ background: '#0d1f1a', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center">
            <BarChart2 size={16} className="text-white" />
          </div>
          <span className="font-bold text-white">FinancePro</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={toggleTheme} className="p-2 rounded-lg text-gray-400 hover:text-white">
            {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
          </button>
          <button onClick={() => setMobileOpen(!mobileOpen)} className="p-2 rounded-lg text-gray-400 hover:text-white">
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      {/* ── Mobile Drawer ── */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="absolute top-14 left-0 w-64 h-[calc(100vh-3.5rem)] overflow-y-auto"
            style={{ background: 'linear-gradient(180deg, #0d1f1a 0%, #0a1a15 100%)' }}>
            <nav className="px-4 py-2 space-y-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === '/'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all',
                      isActive
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'text-gray-400 hover:bg-white/5 hover:text-white',
                    )
                  }
                >
                  <item.icon size={18} />
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="px-4 pb-4 border-t border-white/10 mt-4 pt-4">
              {user && (
                <button onClick={logout} className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm text-red-400 hover:bg-red-500/10 transition-all">
                  <LogOut size={16} /> Sair
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Main Content ── */}
      <div className="flex-1 lg:ml-64 flex flex-col min-h-screen bg-[#0f1117]">
        <main className="flex-1 pt-14 lg:pt-0 pb-20 lg:pb-6 px-4 lg:px-8">
          {children}
        </main>
      </div>

      {/* ── Bottom Mobile Nav ── */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 flex items-center justify-around px-2"
        style={{ background: '#0d1f1a', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-1 px-3 py-1.5 rounded-lg text-[10px] transition-all',
                isActive ? 'text-emerald-400' : 'text-gray-500',
              )
            }
          >
            <item.icon size={20} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
