import { useEffect, useMemo, useState } from 'react'
import {
  ApiError,
  cancelReservation,
  createBorrow,
  createReservation,
  createDevice,
  getAvailability,
  getDevice,
  getMe,
  listAdminMembers,
  listAudit,
  listBorrows,
  listDevices,
  listNotifications,
  listReservations,
  logout,
  markNotificationRead,
  returnBorrow,
  updateDevice,
  updateMember,
  type Availability,
  type Borrow,
  type Device,
  type DeviceStatus,
  type AuditEntry,
  type Member,
  type Notification,
  type Reservation,
} from './api'
import {
  apiMessage,
  authCallbackMessage,
  availabilitySummary,
  blocksForDay,
  borrowStatusLabel,
  deviceStatusLabel,
  deviceStatusTone,
  formatDate,
  occupancyBadge,
  occupancyBlocks,
  reservationStatusLabel,
  suggestSlot,
  timelineDays,
  toInputValue,
  validateDueAt,
  validateInterval,
  type TimelineDay,
} from './ui-rules'
import './App.css'
import { BrandMark, DeviceGlyph, Icon, Modal } from './ui'

type FeedbackArea = 'detail' | 'activity' | 'admin-form' | 'admin-ledger' | 'admin-members'

interface Feedback {
  tone: 'success' | 'error' | 'info'
  text: string
  area: FeedbackArea
}

function operationKey(): string {
  return globalThis.crypto.randomUUID()
}

function deviceName(devices: Device[], id: string): string {
  return devices.find((device) => device.id === id)?.name ?? '设备已归档'
}

function transitionChoices(device: Device): DeviceStatus[] {
  return [device.status, ...device.allowedTransitions]
}

function App() {
  const [view, setView] = useState<'catalog' | 'mine' | 'admin'>('catalog')
  const [devices, setDevices] = useState<Device[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selected, setSelected] = useState<Device | null>(null)
  const [availability, setAvailability] = useState<Availability | null>(null)
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [detailState, setDetailState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [error, setError] = useState<unknown>(null)
  const [member, setMember] = useState<Member | null>(null)
  const [activityState, setActivityState] = useState<'idle' | 'loading' | 'ready' | 'unauthenticated' | 'error'>('idle')
  const [adminState, setAdminState] = useState<'idle' | 'loading' | 'ready' | 'forbidden' | 'error'>('idle')
  const [adminMembers, setAdminMembers] = useState<Member[]>([])
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([])
  const [borrows, setBorrows] = useState<Borrow[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [actionBusy, setActionBusy] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [authError] = useState(() => authCallbackMessage(window.location.search))
  const [now, setNow] = useState(() => new Date())
  const [dueAt, setDueAt] = useState('')
  const [dueError, setDueError] = useState<string | null>(null)
  const [reservationStart, setReservationStart] = useState('')
  const [reservationEnd, setReservationEnd] = useState('')
  const [intervalErrors, setIntervalErrors] = useState<{ startAt?: string; endAt?: string }>({})
  const [returnTarget, setReturnTarget] = useState<Borrow | null>(null)
  const [returnNotes, setReturnNotes] = useState('')
  const [archiveTarget, setArchiveTarget] = useState<Device | null>(null)
  const [newDeviceName, setNewDeviceName] = useState('')
  const [newDeviceCategory, setNewDeviceCategory] = useState('')
  const [newDeviceSerial, setNewDeviceSerial] = useState('')
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatus>('available')
  const [deviceReason, setDeviceReason] = useState('')
  const [editDeviceId, setEditDeviceId] = useState<string | null>(null)
  const [memberAction, setMemberAction] = useState<{
    target: Member
    change: { role?: Member['role']; status?: Member['status'] }
    label: string
  } | null>(null)
  const [memberReason, setMemberReason] = useState('')
  const [logoutError, setLogoutError] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  function loadDevices() {
    setListState('loading')
    setError(null)
    void listDevices()
      .then((loadedDevices) => {
        setDevices(loadedDevices)
        setListState('ready')
      })
      .catch((loadError: unknown) => {
        setError(loadError)
        setListState('error')
      })
  }

  function refreshDetail(id: string) {
    const windowStart = new Date()
    void Promise.all([
      getDevice(id),
      getAvailability(id, windowStart, new Date(windowStart.getTime() + 7 * 24 * 60 * 60 * 1000)),
    ])
      .then(([device, currentAvailability]) => {
        setSelected(device)
        setAvailability(currentAvailability)
        setDetailState('ready')
      })
      .catch((detailError: unknown) => {
        setError(detailError)
        setDetailState('error')
      })
  }

  function loadActivity() {
    setActivityState('loading')
    void getMe()
      .then((currentMember) => {
        setMember(currentMember)
        return Promise.all([listBorrows(), listReservations(), listNotifications()])
      })
      .then(([loadedBorrows, loadedReservations, loadedNotifications]) => {
        setBorrows(loadedBorrows)
        setReservations(loadedReservations)
        setNotifications(loadedNotifications)
        setActivityState('ready')
      })
      .catch((activityError: unknown) => {
        setError(activityError)
        setActivityState(activityError instanceof ApiError && activityError.status === 401 ? 'unauthenticated' : 'error')
      })
  }

  function loadAdmin() {
    setAdminState('loading')
    void Promise.all([listAdminMembers(), listAudit()])
      .then(([members, entries]) => {
        setAdminMembers(members)
        setAuditEntries(entries)
        setAdminState('ready')
      })
      .catch((adminError: unknown) => {
        setError(adminError)
        setAdminState(adminError instanceof ApiError && adminError.status === 403 ? 'forbidden' : 'error')
      })
  }

  useEffect(() => {
    void listDevices()
      .then((loadedDevices) => {
        setDevices(loadedDevices)
        setListState('ready')
      })
      .catch((loadError: unknown) => {
        setError(loadError)
        setListState('error')
      })
  }, [])

  useEffect(() => {
    void getMe()
      .then((currentMember) => setMember(currentMember))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('auth_error')) return
    url.searchParams.delete('auth_error')
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
  }, [])

  useEffect(() => {
    const timer = globalThis.setInterval(() => setNow(new Date()), 60_000)
    return () => globalThis.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (view !== 'mine') return
    void Promise.resolve().then(() => loadActivity())
  }, [view])

  useEffect(() => {
    if (view !== 'admin') return
    void Promise.resolve().then(() => loadAdmin())
  }, [view])

  useEffect(() => {
    if (!selectedId) return

    let cancelled = false
    void Promise.resolve()
      .then(() => {
        if (cancelled) return null
        setDetailState('loading')
        const windowStart = new Date()
        return Promise.all([
          getDevice(selectedId),
          getAvailability(selectedId, windowStart, new Date(windowStart.getTime() + 7 * 24 * 60 * 60 * 1000)),
        ])
      })
      .then((result) => {
        if (!result || cancelled) return
        const [device, currentAvailability] = result
        setSelected(device)
        setAvailability(currentAvailability)
        setDetailState('ready')
      })
      .catch((detailError: unknown) => {
        if (cancelled) return
        setError(detailError)
        setDetailState('error')
      })

    return () => {
      cancelled = true
    }
  }, [selectedId])

  const counts = useMemo(
    () => ({
      total: devices.length,
      available: devices.filter((device) => device.status === 'available').length,
      maintenance: devices.filter((device) => device.status === 'maintenance').length,
    }),
    [devices],
  )

  const timeline = useMemo(() => {
    const blocks = selected
      ? occupancyBlocks(selected.activeBorrow, availability?.reservations ?? [], now)
      : []
    return { blocks, days: timelineDays(now) }
  }, [selected, availability, now])

  function showView(nextView: 'catalog' | 'mine' | 'admin') {
    setView(nextView)
    if (nextView === 'catalog') setFeedback(null)
  }

  function showAdmin() {
    if (member?.role !== 'admin') return
    setView('admin')
  }

  function chooseDevice(id: string) {
    setSelectedId(id)
    setView('catalog')
    setFeedback(null)
    setDueError(null)
    setIntervalErrors({})
  }

  function handleBorrow() {
    if (!selectedId || actionBusy) return
    const check = validateDueAt(dueAt, new Date())
    if (!check.ok || !check.dueAt) {
      setDueError(check.fieldErrors.dueAt ?? '请选择归还期限')
      return
    }
    setDueError(null)
    setActionBusy('borrow')
    setFeedback(null)
    void createBorrow({ deviceId: selectedId, dueAt: check.dueAt.toISOString() }, operationKey())
      .then(() => {
        setFeedback({ tone: 'success', text: '借用已登记，设备占用状态已更新。', area: 'detail' })
        setDueAt('')
        loadDevices()
        refreshDetail(selectedId)
        if (member) loadActivity()
      })
      .catch((actionError: unknown) => {
        setDueAt('')
        setFeedback({ tone: 'error', text: apiMessage(actionError), area: 'detail' })
      })
      .finally(() => setActionBusy(null))
  }

  function handleReservation() {
    if (!selectedId || actionBusy) return
    const check = validateInterval(reservationStart, reservationEnd, new Date())
    if (!check.ok || !check.startAt || !check.endAt) {
      setIntervalErrors(check.fieldErrors)
      return
    }
    setIntervalErrors({})
    setActionBusy('reserve')
    setFeedback(null)
    void createReservation(
      {
        deviceId: selectedId,
        startAt: check.startAt.toISOString(),
        endAt: check.endAt.toISOString(),
      },
      operationKey(),
    )
      .then(() => {
        setFeedback({ tone: 'success', text: '预约已创建，冲突检查由服务端完成。', area: 'detail' })
        setReservationStart('')
        setReservationEnd('')
        loadDevices()
        refreshDetail(selectedId)
        if (member) loadActivity()
      })
      .catch((actionError: unknown) => {
        setReservationStart('')
        setReservationEnd('')
        setFeedback({ tone: 'error', text: apiMessage(actionError), area: 'detail' })
      })
      .finally(() => setActionBusy(null))
  }

  function applySuggestedSlot(day: TimelineDay) {
    const slot = suggestSlot(timeline.blocks, day, new Date())
    if (!slot) {
      setFeedback({ tone: 'error', text: '这一天没有足够长的空闲时段，请换一天或手动填写时间。', area: 'detail' })
      return
    }
    setReservationStart(toInputValue(slot.startAt))
    setReservationEnd(toInputValue(slot.endAt))
    setIntervalErrors({})
    setFeedback({
      tone: 'info',
      text: `已填入空闲时段 ${formatDate(slot.startAt)} — ${formatDate(slot.endAt)}，确认后可创建预约。`,
      area: 'detail',
    })
  }

  function confirmReturn() {
    if (!returnTarget || actionBusy) return
    const target = returnTarget
    setActionBusy(`return:${target.id}`)
    setFeedback(null)
    void returnBorrow(target.id, operationKey(), returnNotes.trim())
      .then(() => {
        setFeedback({ tone: 'success', text: '归还已确认，设备恢复可借用。', area: 'activity' })
        setReturnTarget(null)
        setReturnNotes('')
        loadActivity()
        loadDevices()
        if (selectedId) refreshDetail(selectedId)
      })
      .catch((actionError: unknown) => {
        setReturnTarget(null)
        setReturnNotes('')
        setFeedback({ tone: 'error', text: apiMessage(actionError), area: 'activity' })
      })
      .finally(() => setActionBusy(null))
  }

  function handleCancel(id: string) {
    if (actionBusy) return
    setActionBusy(`cancel:${id}`)
    setFeedback(null)
    void cancelReservation(id, operationKey())
      .then(() => {
        setFeedback({ tone: 'success', text: '预约已取消。', area: 'activity' })
        loadActivity()
        loadDevices()
        if (selectedId) refreshDetail(selectedId)
      })
      .catch((actionError: unknown) => {
        setFeedback({ tone: 'error', text: apiMessage(actionError), area: 'activity' })
      })
      .finally(() => setActionBusy(null))
  }

  function handleReadNotification(notification: Notification) {
    if (notification.readAt || actionBusy) return
    setActionBusy(`read:${notification.id}`)
    void markNotificationRead(notification.id)
      .then(() => setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item)))
      .catch((actionError: unknown) => setFeedback({ tone: 'error', text: apiMessage(actionError), area: 'activity' }))
      .finally(() => setActionBusy(null))
  }

  function handleCreateDevice() {
    if (!newDeviceName.trim() || actionBusy) return
    setActionBusy('create-device')
    setFeedback(null)
    void createDevice({
      name: newDeviceName.trim(),
      category: newDeviceCategory.trim() || undefined,
      serialNumber: newDeviceSerial.trim() || undefined,
    })
      .then(() => {
        setFeedback({ tone: 'success', text: '设备已登记，系统已生成唯一资产编号。', area: 'admin-form' })
        setNewDeviceName('')
        setNewDeviceCategory('')
        setNewDeviceSerial('')
        loadDevices()
        loadAdmin()
      })
      .catch((actionError: unknown) => {
        setNewDeviceName('')
        setNewDeviceCategory('')
        setNewDeviceSerial('')
        setFeedback({ tone: 'error', text: apiMessage(actionError), area: 'admin-form' })
      })
      .finally(() => setActionBusy(null))
  }

  function requestStatusUpdate(device: Device) {
    if (deviceStatus === 'archived' && device.status !== 'archived') {
      setArchiveTarget(device)
      return
    }
    handleUpdateDevice()
  }

  function handleUpdateDevice() {
    if (!editDeviceId || actionBusy) return
    const targetId = editDeviceId
    setActionBusy(`update-device:${targetId}`)
    setFeedback(null)
    void updateDevice(targetId, { status: deviceStatus, reason: deviceReason.trim() })
      .then(() => {
        setFeedback({ tone: 'success', text: '设备状态已更新，变更已写入审计。', area: 'admin-ledger' })
        setEditDeviceId(null)
        setDeviceStatus('available')
        setDeviceReason('')
        setArchiveTarget(null)
        loadDevices()
        loadAdmin()
        if (selectedId === targetId) refreshDetail(targetId)
      })
      .catch((actionError: unknown) => {
        setFeedback({ tone: 'error', text: apiMessage(actionError), area: 'admin-ledger' })
        setEditDeviceId(null)
        setDeviceStatus('available')
        setDeviceReason('')
        setArchiveTarget(null)
        loadDevices()
      })
      .finally(() => setActionBusy(null))
  }

  function handleUpdateMember() {
    if (!memberAction || actionBusy) return
    const action = memberAction
    const reason = memberReason.trim()
    if (!reason) return
    setActionBusy(`member:${action.target.id}`)
    setFeedback(null)
    void updateMember(action.target.id, { ...action.change, reason })
      .then(() => {
        setFeedback({ tone: 'success', text: `${action.label}已完成，变更已写入审计。`, area: 'admin-members' })
        setMemberAction(null)
        setMemberReason('')
        loadAdmin()
      })
      .catch((actionError: unknown) => {
        setFeedback({ tone: 'error', text: apiMessage(actionError), area: 'admin-members' })
        setMemberAction(null)
        setMemberReason('')
        loadAdmin()
      })
      .finally(() => setActionBusy(null))
  }

  function handleLogout() {
    if (actionBusy) return
    setActionBusy('logout')
    setLogoutError(false)
    void logout()
      .then(() => window.location.assign('/'))
      .catch(() => {
        setLogoutError(true)
        setActionBusy(null)
      })
  }

  const unreadCount = notifications.filter((notification) => !notification.readAt).length
  const badgeFor = (device: Device) => occupancyBadge(device, now)
  const borrowedCount = devices.filter((device) => device.activeBorrow !== null).length
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase()
  const visibleDevices = devices.filter((device) => {
    const matchesQuery = !normalizedQuery || `${device.name} ${device.assetNumber} ${device.category}`.toLocaleLowerCase().includes(normalizedQuery)
    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'available' && device.status === 'available' && device.activeBorrow === null)
      || (statusFilter === 'borrowed' && device.activeBorrow !== null)
      || (statusFilter === 'maintenance' && device.status === 'maintenance')
      || (statusFilter === 'other' && ['lost', 'archived'].includes(device.status))
    return matchesQuery && matchesStatus
  })

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="/" onClick={() => showView('catalog')} aria-label="OODA 设备共享首页">
            <BrandMark />
            <span className="brand-copy"><strong>OODA</strong><small>设备共享工作台</small></span>
          </a>
          <nav className="main-nav" aria-label="主导航">
            <button className={view === 'catalog' ? 'nav-link active' : 'nav-link'} type="button" onClick={() => showView('catalog')} aria-current={view === 'catalog' ? 'page' : undefined}><Icon name="grid" size={18} />设备目录</button>
            <button className={view === 'mine' ? 'nav-link active' : 'nav-link'} type="button" onClick={() => showView('mine')} aria-current={view === 'mine' ? 'page' : undefined}><Icon name="records" size={18} />我的记录{unreadCount > 0 && <span className="nav-badge">{unreadCount}</span>}</button>
            {member?.role === 'admin' && <button className={view === 'admin' ? 'nav-link active' : 'nav-link'} type="button" onClick={showAdmin} aria-current={view === 'admin' ? 'page' : undefined}><Icon name="settings" size={18} />管理工作台</button>}
          </nav>
          <div className="topbar-actions">
            <span className="system-status"><i />服务在线</span>
            {member ? (
              <>
                <span className="member-chip"><span className="member-avatar">{member.displayName.slice(0, 1)}</span><span className="member-copy"><strong>{member.displayName}</strong><small>{member.role === 'admin' ? '管理员' : '成员'}</small></span></span>
                <button className="logout-button" type="button" onClick={handleLogout} disabled={Boolean(actionBusy)} aria-label="退出登录" title="退出登录"><Icon name="logout" size={18} /><span>{actionBusy === 'logout' ? '退出中…' : '退出登录'}</span></button>
                {logoutError && <span className="logout-error" role="alert">退出失败，请重试</span>}
              </>
            ) : <a className="login-link" href="/auth/login">登录<Icon name="arrow" size={17} /></a>}
          </div>
        </div>
      </header>

      <main className="page-content">
        {authError && <div className="workspace-feedback error auth-callback-feedback" role="alert"><span>{authError}</span><a href="/auth/login">重新登录</a></div>}
        {view === 'catalog' ? (
          <>
            <section className="page-header">
              <div className="page-heading">
                <div><h1>设备目录</h1><p className="lede">找到需要的设备，查看占用情况并完成借用或预约。</p></div>
                <button className="refresh-button" type="button" onClick={loadDevices} disabled={listState === 'loading'}><Icon name="refresh" size={17} className={listState === 'loading' ? 'spin' : ''} />刷新目录</button>
              </div>
              <div className="overview-strip" aria-label="设备概览">
                <div className="overview-item"><span>设备总数</span><strong>{counts.total}<small>台</small></strong></div>
                <div className="overview-item"><span>台账可用</span><strong>{counts.available}<small>台</small></strong></div>
                <div className="overview-item"><span>当前借出</span><strong>{borrowedCount}<small>台</small></strong></div>
                <div className="overview-item"><span>维护中</span><strong>{counts.maintenance}<small>台</small></strong></div>
              </div>
            </section>

            <section className="catalog-section">
              {listState === 'loading' && <div className="state-panel loading-panel"><span className="loader" /><p>正在同步设备目录…</p></div>}
              {listState === 'error' && (
                <div className="state-panel error-panel">
                  <span className="state-icon">!</span><h3>目录暂时无法打开</h3><p>{apiMessage(error)}</p>
                  <div className="state-actions"><button type="button" className="primary-button" onClick={loadDevices}>重新加载</button>{error instanceof ApiError && error.status === 401 && <a className="secondary-button" href="/auth/login">去登录</a>}</div>
                </div>
              )}
              {listState === 'ready' && devices.length === 0 && <div className="state-panel empty-panel"><span className="state-icon">○</span><h3>还没有设备</h3><p>管理员登记第一件设备后，它会出现在这里。</p></div>}
              {listState === 'ready' && devices.length > 0 && (
                <div className="catalog-layout">
                  <div className="catalog-browser">
                    <div className="catalog-toolbar">
                      <label className="search-field"><Icon name="search" size={19} /><span className="sr-only">搜索设备</span><input type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="搜索名称、资产编号或类别" /></label>
                      <label className="filter-field"><span className="sr-only">按状态筛选</span><select aria-label="按状态筛选" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">全部状态</option><option value="available">当前可借</option><option value="borrowed">借出中</option><option value="maintenance">维修中</option><option value="other">其他状态</option></select></label>
                    </div>
                    <div className="list-meta"><span>{visibleDevices.length} 台设备</span><small>选择设备查看详情</small></div>
                    <div className="device-grid">
                      {visibleDevices.map((device) => (
                        <button className={`device-card ${selectedId === device.id ? 'selected' : ''}`} key={device.id} type="button" onClick={() => chooseDevice(device.id)} aria-pressed={selectedId === device.id}>
                          <span className="device-icon"><DeviceGlyph device={device} /></span>
                          <span className="device-card-copy"><strong>{device.name}</strong><small>{device.assetNumber}</small><span>{device.category || '未分类'}</span></span>
                          <span className="device-card-tail"><span className={`status-pill ${badgeFor(device).tone}`}><i />{badgeFor(device).label}</span><Icon name="chevron" size={17} /></span>
                        </button>
                      ))}
                    </div>
                    {visibleDevices.length === 0 && <div className="filter-empty"><Icon name="search" size={26} /><strong>没有找到匹配的设备</strong><p>试试其他关键词或状态。</p><button className="secondary-button" type="button" onClick={() => { setSearchQuery(''); setStatusFilter('all') }}>清除筛选</button></div>}
                  </div>
                  <aside className="detail-panel" aria-live="polite" aria-label="设备详情">
                    {!selectedId && <div className="detail-placeholder"><span className="placeholder-visual"><Icon name="devices" size={32} /></span><h2>从这里开始</h2><p>选择左侧设备，查看占用时间<br />并完成借用或预约。</p><span className="placeholder-hint"><Icon name="arrow" size={16} />设备详情将在这里显示</span></div>}
                    {selectedId && detailState === 'loading' && <div className="detail-placeholder"><span className="loader" /><p>正在加载设备详情…</p></div>}
                    {selectedId && detailState === 'error' && <div className="detail-placeholder error-text"><span><Icon name="info" size={24} /></span><p>{apiMessage(error)}</p></div>}
                    {selected && selected.id === selectedId && detailState === 'ready' && (
                      <div className="detail-content">
                        <div className="detail-top"><span className="detail-id">{selected.assetNumber}</span><span className={`status-pill ${badgeFor(selected).tone}`}><i />{badgeFor(selected).label}</span></div>
                        <div className="detail-title-row"><span className="detail-device-icon"><DeviceGlyph device={selected} /></span><div><h2>{selected.name}</h2><p className="detail-category">{selected.category || '未分类设备'}</p></div></div>
                        <dl className="detail-list"><div><dt>序列号</dt><dd>{selected.serialNumber || '未登记'}</dd></div><div><dt>未来七天</dt><dd>{availabilitySummary(timeline.blocks, now)}</dd></div><div><dt>台账状态</dt><dd>{deviceStatusLabel[selected.status]}</dd></div></dl>
                        <div className="timeline-block">
                          <div className="timeline-heading"><span>未来 7 天占用</span><small>点击空闲时段可填入预约时间</small></div>
                          <div className="timeline">
                            {timeline.days.map((day) => (
                              <div className="timeline-row" key={day.key}>
                                <span className="timeline-day">{day.label}</span>
                                <div
                                  className="timeline-track"
                                  role="button"
                                  tabIndex={0}
                                  aria-label={`为 ${day.label} 填入空闲时段`}
                                  onClick={() => applySuggestedSlot(day)}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter' || event.key === ' ') {
                                      event.preventDefault()
                                      applySuggestedSlot(day)
                                    }
                                  }}
                                >
                                  {blocksForDay(timeline.blocks, day).map((block) => (
                                    <span
                                      key={`${block.kind}-${block.startAt.toISOString()}`}
                                      className={`timeline-bar ${block.kind}${block.overdue ? ' overdue' : ''}`}
                                      style={{ left: `${block.left}%`, width: `${block.width}%` }}
                                    >{block.label}</span>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                        {selected.maintenanceNotes && <div className="maintenance-note"><Icon name="info" size={18} /><p>{selected.maintenanceNotes}</p></div>}
                        {member ? (
                          <div className="action-stack">
                            <h3 className="action-title"><Icon name="clock" size={18} />立即借用</h3>
                            <div className="field-wrap"><label>归还期限<input type="datetime-local" aria-label="借用至" value={dueAt} min={toInputValue(now)} onChange={(event) => { setDueAt(event.target.value); setDueError(null) }} /></label>{dueError && <span className="field-error" role="alert">{dueError}</span>}</div>
                            <button className="detail-action" type="button" onClick={handleBorrow} disabled={!dueAt || selected.status !== 'available' || selected.activeBorrow !== null || Boolean(actionBusy)} title={selected.activeBorrow ? '设备当前借出中，归还后才能再次借出' : undefined}><span>{actionBusy === 'borrow' ? '正在登记…' : '借用这件设备'}</span><Icon name="arrow" size={18} /></button>
                            <div className="reservation-fields">
                              <h3 className="action-title"><Icon name="calendar" size={18} />预约未来时段</h3>
                              <div className="time-grid"><div className="field-wrap"><label>开始时间<input type="datetime-local" aria-label="开始" value={reservationStart} min={toInputValue(now)} onChange={(event) => { setReservationStart(event.target.value); setIntervalErrors((current) => ({ ...current, startAt: undefined })) }} /></label>{intervalErrors.startAt && <span className="field-error" role="alert">{intervalErrors.startAt}</span>}</div><div className="field-wrap"><label>结束时间<input type="datetime-local" aria-label="结束" value={reservationEnd} min={reservationStart || toInputValue(now)} onChange={(event) => { setReservationEnd(event.target.value); setIntervalErrors((current) => ({ ...current, endAt: undefined })) }} /></label>{intervalErrors.endAt && <span className="field-error" role="alert">{intervalErrors.endAt}</span>}</div></div>
                              <button className="secondary-action" type="button" onClick={handleReservation} disabled={!reservationStart || !reservationEnd || selected.status !== 'available' || Boolean(actionBusy)}>{actionBusy === 'reserve' ? '正在创建…' : '创建预约'}</button>
                            </div>
                            {feedback?.area === 'detail' && <p className={`action-feedback ${feedback.tone}`} role="status">{feedback.text}</p>}
                          </div>
                        ) : (
                          <a className="detail-action" href="/auth/login"><span>登录后借用或预约</span><Icon name="arrow" size={18} /></a>
                        )}
                        <p className="updated-at">最后更新 · {formatDate(selected.updatedAt)}</p>
                      </div>
                    )}
                  </aside>
                </div>
              )}
            </section>
          </>
        ) : view === 'mine' ? (
          <section className="workspace-section">
            <div className="section-heading"><div><h1>我的记录</h1><p className="lede">当前账号名下的借用、预约和逾期提醒。</p></div><button className="refresh-button" type="button" onClick={loadActivity} disabled={activityState === 'loading'}><Icon name="refresh" size={17} />刷新</button></div>
            {feedback?.area === 'activity' && <p className={`workspace-feedback ${feedback.tone}`} role="status">{feedback.text}</p>}
            {activityState === 'loading' && <div className="state-panel loading-panel"><span className="loader" /><p>正在读取你的记录…</p></div>}
            {activityState === 'unauthenticated' && <div className="state-panel error-panel"><span className="state-icon">!</span><h3>需要登录</h3><p>只有服务端确认的成员身份才能查看本人记录。</p><a className="primary-button" href="/auth/login">登录 OODA</a></div>}
            {activityState === 'error' && <div className="state-panel error-panel"><span className="state-icon">!</span><h3>记录暂时无法打开</h3><p>{apiMessage(error)}</p><button className="primary-button" type="button" onClick={loadActivity}>重新加载</button></div>}
            {activityState === 'ready' && (
              <div className="workspace-grid">
                <div className="workspace-main">
                  <section className="record-section"><div className="record-heading"><h2>借用记录</h2><span>{borrows.length}</span></div>
                    {borrows.length === 0 ? <p className="record-empty">还没有借用记录。</p> : <div className="record-list">{borrows.map((borrow) => <article className="record-card" key={borrow.id}><div><strong>{deviceName(devices, borrow.deviceId)}</strong><small>{borrowStatusLabel(borrow.status)} · 借出于 {formatDate(borrow.borrowedAt)}{borrow.returnNotes ? ` · 归还说明：${borrow.returnNotes}` : ''}</small></div><span className={`record-status ${borrow.status === 'active' ? 'warning' : 'muted'}`}>{borrow.status === 'active' ? '应还 ' + formatDate(borrow.dueAt) : '已于 ' + formatDate(borrow.returnedAt ?? borrow.dueAt) }</span>{borrow.status === 'active' && <button className="small-action" type="button" onClick={() => { setReturnTarget(borrow); setReturnNotes('') }} disabled={Boolean(actionBusy)}>确认归还</button>}</article>)}</div>}
                  </section>
                  <section className="record-section"><div className="record-heading"><h2>预约记录</h2><span>{reservations.length}</span></div>
                    {reservations.length === 0 ? <p className="record-empty">还没有预约记录。</p> : <div className="record-list">{reservations.map((reservation) => <article className="record-card" key={reservation.id}><div><strong>{deviceName(devices, reservation.deviceId)}</strong><small>{formatDate(reservation.startAt)} — {formatDate(reservation.endAt)}</small></div><span className={`record-status ${reservation.status === 'active' ? 'positive' : 'muted'}`}>{reservationStatusLabel(reservation.status)}</span>{reservation.status === 'active' && <button className="small-action" type="button" onClick={() => handleCancel(reservation.id)} disabled={Boolean(actionBusy)}>取消预约</button>}</article>)}</div>}
                  </section>
                </div>
                <aside className="notification-panel"><div className="record-heading"><h2>提醒</h2><span>{unreadCount}</span></div>{notifications.length === 0 ? <p className="record-empty">暂无提醒。</p> : <div className="notification-list">{notifications.map((notification) => <button className={`notification-item ${notification.readAt ? 'read' : ''}`} key={notification.id} type="button" onClick={() => handleReadNotification(notification)}><i /> <span><strong>{notification.stage === 'overdue' ? '设备已超期' : '设备占用提醒'}</strong><small>借用记录 · {notification.borrowId.slice(0, 8)} · {notification.readAt ? '已读' : '点击标记已读'}</small></span></button>)}</div>}</aside>
              </div>
            )}
          </section>
        ) : (
          <section className="workspace-section admin-workspace">
            <div className="section-heading"><div><h1>管理工作台</h1><p className="lede">登记设备、维护生命周期状态、管理成员角色，并查看责任审计。</p></div><button className="refresh-button" type="button" onClick={loadAdmin} disabled={adminState === 'loading'}><Icon name="refresh" size={17} />刷新</button></div>
            {adminState === 'loading' && <div className="state-panel loading-panel"><span className="loader" /><p>正在读取管理数据…</p></div>}
            {adminState === 'forbidden' && <div className="state-panel error-panel"><span className="state-icon">!</span><h3>没有管理权限</h3><p>管理员权限由服务端会话确认，不能通过前端切换。</p></div>}
            {adminState === 'error' && <div className="state-panel error-panel"><span className="state-icon">!</span><h3>工作台暂时无法打开</h3><p>{apiMessage(error)}</p><button className="primary-button" type="button" onClick={loadAdmin}>重新加载</button></div>}
            {adminState === 'ready' && <div className="admin-grid">
              <section className="record-section admin-form"><div className="record-heading"><h2>登记设备</h2><span>新</span></div><div className="form-grid"><label>设备名称<input value={newDeviceName} onChange={(event) => setNewDeviceName(event.target.value)} placeholder="例如：Sony A7 IV" /></label><label>类别<input value={newDeviceCategory} onChange={(event) => setNewDeviceCategory(event.target.value)} placeholder="相机 / 音频 / 灯光" /></label><label>序列号（可选）<input value={newDeviceSerial} onChange={(event) => setNewDeviceSerial(event.target.value)} /></label></div><button className="primary-button" type="button" onClick={handleCreateDevice} disabled={!newDeviceName.trim() || Boolean(actionBusy)}>登记设备</button>{feedback?.area === 'admin-form' && <p className={`form-feedback ${feedback.tone}`} role="status">{feedback.text}</p>}</section>
              <section className="record-section"><div className="record-heading"><h2>设备台账</h2><span>{devices.length}</span></div>{feedback?.area === 'admin-ledger' && <p className={`form-feedback ledger-feedback ${feedback.tone}`} role="status">{feedback.text}</p>}<div className="admin-device-list">{devices.length === 0 ? <p className="record-empty">暂无设备。</p> : devices.map((device) => <article className="admin-device-row" key={device.id}><div><strong>{device.name}</strong><small>{device.assetNumber} · {device.category || '未分类'}</small></div><span className={`record-status ${deviceStatusTone[device.status]}`}>{deviceStatusLabel[device.status]}</span><select value={editDeviceId === device.id ? deviceStatus : device.status} disabled={device.allowedTransitions.length === 0} onChange={(event) => { setEditDeviceId(device.id); setDeviceStatus(event.target.value as DeviceStatus); setDeviceReason('') }} aria-label={`${device.name}状态`}>{transitionChoices(device).map((status) => <option key={status} value={status}>{deviceStatusLabel[status]}</option>)}</select>{editDeviceId === device.id && deviceStatus !== device.status && <div className="admin-change"><input value={deviceReason} onChange={(event) => setDeviceReason(event.target.value)} placeholder="状态变更原因（必填）" /><button className="small-action" type="button" onClick={() => requestStatusUpdate(device)} disabled={!deviceReason.trim() || Boolean(actionBusy)}>保存</button></div>}</article>)}</div></section>
              <section className="record-section"><div className="record-heading"><h2>成员</h2><span>{adminMembers.length}</span></div>{feedback?.area === 'admin-members' && <p className={`form-feedback ledger-feedback ${feedback.tone}`} role="status">{feedback.text}</p>}<div className="member-list">{adminMembers.map((adminMember) => {
                const isSelf = member?.id === adminMember.id
                const editing = memberAction?.target.id === adminMember.id
                return (
                  <div className="member-row" key={adminMember.id}>
                    <div className="member-row-info">
                      <span>{adminMember.displayName}{isSelf && <em className="self-tag">（我）</em>}</span>
                      <small>{adminMember.role === 'admin' ? '管理员' : '成员'} · {adminMember.status === 'active' ? '启用' : '已停用'}</small>
                    </div>
                    {!isSelf && !editing && (
                      <div className="member-row-actions">
                        {adminMember.role === 'member'
                          ? <button className="small-action" type="button" onClick={() => { setMemberAction({ target: adminMember, change: { role: 'admin' }, label: `将 ${adminMember.displayName} 设为管理员` }); setMemberReason('') }} disabled={Boolean(actionBusy)}>设为管理员</button>
                          : <button className="small-action" type="button" onClick={() => { setMemberAction({ target: adminMember, change: { role: 'member' }, label: `取消 ${adminMember.displayName} 的管理员` }); setMemberReason('') }} disabled={Boolean(actionBusy)}>取消管理员</button>}
                        {adminMember.status === 'active'
                          ? <button className="small-action danger" type="button" onClick={() => { setMemberAction({ target: adminMember, change: { status: 'inactive' }, label: `停用 ${adminMember.displayName}` }); setMemberReason('') }} disabled={Boolean(actionBusy)}>停用</button>
                          : <button className="small-action" type="button" onClick={() => { setMemberAction({ target: adminMember, change: { status: 'active' }, label: `启用 ${adminMember.displayName}` }); setMemberReason('') }} disabled={Boolean(actionBusy)}>启用</button>}
                      </div>
                    )}
                    {editing && (
                      <div className="admin-change">
                        <input value={memberReason} onChange={(event) => setMemberReason(event.target.value)} placeholder={`${memberAction.label}：原因（必填）`} aria-label="成员变更原因" />
                        <button className="small-action" type="button" onClick={handleUpdateMember} disabled={!memberReason.trim() || Boolean(actionBusy)}>保存</button>
                        <button className="small-action muted-action" type="button" onClick={() => { setMemberAction(null); setMemberReason('') }} disabled={Boolean(actionBusy)}>取消</button>
                      </div>
                    )}
                  </div>
                )
              })}</div></section>
              <section className="record-section audit-section"><div className="record-heading"><h2>最近审计</h2><span>{auditEntries.length}</span></div>{auditEntries.length === 0 ? <p className="record-empty">暂无审计记录。</p> : <div className="audit-list">{auditEntries.slice(0, 20).map((entry) => <div className="audit-row" key={entry.id}><div><strong>{entry.action}</strong><small>{entry.entityType} · {entry.entityId.slice(0, 12)}</small></div><span className={`record-status ${entry.result === 'success' ? 'positive' : 'warning'}`}>{entry.result === 'success' ? '成功' : entry.result === 'denied' ? '拒绝' : '失败'}</span><time>{formatDate(entry.occurredAt)}</time></div>)}</div>}</section>
            </div>}
          </section>
        )}
      </main>
      {returnTarget && (
        <Modal titleId="return-dialog-title" onClose={() => { if (!actionBusy) { setReturnTarget(null); setReturnNotes('') } }}>
          <span className="dialog-symbol"><Icon name="check" size={24} /></span>
          <h2 id="return-dialog-title">确认归还「{deviceName(devices, returnTarget.deviceId)}」？</h2>
          <p className="dialog-note">归还后设备恢复可借用，借用记录转为已归还且不可撤销。如有损坏、配件缺失或保养需求，请在下方说明，管理员可在审计中追溯。</p>
          <label className="dialog-field">归还说明（可选）
            <textarea value={returnNotes} onChange={(event) => setReturnNotes(event.target.value)} placeholder="例如：镜头有轻微划痕，配件已齐全归还。" rows={3} />
          </label>
          <div className="dialog-actions">
            <button className="secondary-action" type="button" onClick={() => { setReturnTarget(null); setReturnNotes('') }} disabled={Boolean(actionBusy)}>取消</button>
            <button className="primary-button" type="button" onClick={confirmReturn} disabled={Boolean(actionBusy)}>{actionBusy ? '提交中…' : '确认归还'}</button>
          </div>
        </Modal>
      )}
      {archiveTarget && (
        <Modal titleId="archive-dialog-title" onClose={() => { if (!actionBusy) setArchiveTarget(null) }}>
          <span className="dialog-symbol danger"><Icon name="info" size={24} /></span>
          <h2 id="archive-dialog-title">归档「{archiveTarget.name}」？</h2>
          <p className="dialog-note">归档是终止状态：设备将退出可借用列表，之后不能再恢复为可借用或维修中。此操作会记录原因并写入审计，且不可撤销。</p>
          <div className="dialog-actions">
            <button className="secondary-action" type="button" onClick={() => setArchiveTarget(null)} disabled={Boolean(actionBusy)}>取消</button>
            <button className="danger-button" type="button" onClick={handleUpdateDevice} disabled={Boolean(actionBusy)}>{actionBusy ? '提交中…' : '确认归档'}</button>
          </div>
        </Modal>
      )}
      <footer className="footer"><span className="footer-brand"><BrandMark />OODA · 工作室设备共享</span><span><i />设备状态由服务端实时计算</span></footer>
    </div>
  )
}

export default App
