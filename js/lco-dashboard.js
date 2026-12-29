/* ============================================
   LCO CONNECT — LCO Dashboard Logic
   Phase 4 & 5: LCO Admin Dashboard, Plans & Subscriptions
   ============================================
   Follows the same IIFE pattern as super-admin.js.
   Uses LCOAuth shared module for authentication.
   ============================================ */

(function () {
  'use strict';

  /* ══════════════════════════════════════════════
     SUPABASE CLIENT (from shared auth module)
     ══════════════════════════════════════════════ */

  var sb = LCOAuth.getClient();


  /* ══════════════════════════════════════════════
     STATE
     ══════════════════════════════════════════════ */

  var currentUser = null;
  var lcoData = null;       // lco_applications row
  var lcoId = null;         // lco_applications.id (tenant key)
  var currentView = 'overview';

  // Customer state
  var allCustomers = [];
  var currentDetailCustomer = null;
  var currentFilter = 'all';
  var currentSearch = '';
  var currentServiceCatFilter = 'all';   // Phase 7: service category filter
  var currentPortalFilter = 'all';        // Phase 7: portal/invitation status filter

  // Phase 5: Plans & Subscriptions state
  var allPlans = [];
  var allSubscriptions = [];
  var currentPlanFilterType = 'all';
  var currentPlanFilterStatus = 'all';
  var currentPlanSearch = '';

  // Phase 8: Billing & Payments state
  var allBills = [];
  var allPayments = [];
  var currentBillFilter = 'all';
  var currentBillSearch = '';

  // Phase 9: Service Requests state
  var allRequests = [];
  var currentReqStatusFilter = 'ALL';
  var currentReqPriorityFilter = 'ALL';
  var currentReqCategoryFilter = 'ALL';
  var currentReqSearch = '';

  var customersLoaded = false;
  var customersLoadFailed = false;
  var subscriptionsLoadFailed = false;
  var notifOffset = 0;
  var notifHasMore = false;
  var reportTechDropdownLoaded = false;

  // Phase 10: Technicians state
  var allTechnicians = [];
  var currentTechStatusFilter = 'ALL';
  var currentTechInviteFilter = 'ALL';
  var currentTechSearch = '';


  /* ══════════════════════════════════════════════
     AUTH GUARD
     ══════════════════════════════════════════════ */

  async function initAuth() {
    if (!sb) {
      showToast('Connection unavailable. Please refresh.', 'error');
      return;
    }

    try {
      var authData = await LCOAuth.requireRole('LCO_ADMIN', 'ACTIVE');
      if (!authData) return;

      currentUser = {
        id: authData.session.user.id,
        email: authData.profile.email || authData.session.user.email,
        role: authData.profile.role
      };

      // Fetch LCO application data (business info)
      var { data: lco, error: lcoError } = await sb.from('lco_applications')
        .select('*')
        .eq('user_id', currentUser.id)
        .eq('status', 'APPROVED')
        .limit(1)
        .maybeSingle();

      if (lcoError || !lco) {
        await LCOAuth.signOut();
        LCOAuth.redirectToLogin();
        return;
      }

      lcoData = lco;
      lcoId = lco.id;

      // Show dashboard
      document.getElementById('lcoLoadingScreen').style.display = 'none';
      document.getElementById('lcoDashboardContainer').style.display = 'block';

      // Set header info
      var bizNameEl = document.getElementById('lcoBizName');
      if (bizNameEl) bizNameEl.textContent = lcoData.business_name;

      // Initialize dashboard
      initDashboard();

    } catch (e) {
      console.error('LCO Auth check failed:', e);
      LCOAuth.redirectToLogin();
    }
  }


  /* ══════════════════════════════════════════════
     DASHBOARD INITIALIZATION
     ══════════════════════════════════════════════ */

  function initDashboard() {
    setupNavigation();
    setupLogout();
    setupMobileNav();
    setupSearch();
    setupFilters();
    setupStatCardClicks();
    setupAddCustomerModal();
    setupEditCustomerModal();    // Phase 7
    setupChangeStatusModal();   // Phase 7
    setupPlanListeners();
    setupSubscriptionModal();
    setupBillingListeners();    // Phase 8
    setupGenerateBillModal();  // Phase 8
    setupRecordPaymentModal();  // Phase 8
    setupRequestListeners();    // Phase 9
    setupManageRequestModal();  // Phase 9
    setupTechnicianListeners(); // Phase 10
    setupAddTechModal();        // Phase 10
    setupNotificationCenterListeners(); // Phase 11 Batch 1
    setupAnalyticsListeners();  // Phase 12 Batch 2
    setupReportListeners();     // Phase 12 Batch 3B

    // Load initial data
    loadStats();
    loadCustomers();
    loadPlans();
    loadSubscriptions();
    loadNotifications();
    loadBillingData();         // Phase 8
    loadRequests();            // Phase 9
    loadTechnicians();         // Phase 10
  }


  /* ══════════════════════════════════════════════
     NAVIGATION
     ══════════════════════════════════════════════ */

  function setupNavigation() {
    var navItems = document.querySelectorAll('.lco-nav-item[data-view]');
    navItems.forEach(function (item) {
      item.addEventListener('click', function () {
        switchView(item.dataset.view);
        closeMobileNav();
      });
    });
  }

  function switchView(viewName) {
    currentView = viewName;

    // Update nav
    document.querySelectorAll('.lco-nav-item').forEach(function (item) {
      item.classList.toggle('active', item.dataset.view === viewName);
    });

    // Update views
    document.querySelectorAll('.lco-view').forEach(function (view) {
      view.classList.remove('active');
    });
    var targetView = document.getElementById('view-' + viewName);
    if (targetView) targetView.classList.add('active');

    // Load data for specific views
    if (viewName === 'overview') {
      loadStats();
      loadRecentCustomers();
    } else if (viewName === 'analytics') {
      loadAnalyticsDashboard();
    } else if (viewName === 'reports') {
      if (!reportTechDropdownLoaded) populateReportTechnicianDropdown();
      loadCurrentReport();
    } else if (viewName === 'customers') {
      renderCustomersTable();
    } else if (viewName === 'plans') {
      loadPlans();
    } else if (viewName === 'services') {
      renderServicesSummary();
    } else if (viewName === 'billing') {
      loadBillingData();
    } else if (viewName === 'requests') {
      loadRequests();
    } else if (viewName === 'technicians') {
      loadTechnicians();
    } else if (viewName === 'notifications') {
      loadNotifications();
    } else if (viewName === 'profile') {
      renderProfile();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }


  /* ══════════════════════════════════════════════
     MOBILE NAVIGATION
     ══════════════════════════════════════════════ */

  function setupMobileNav() {
    var toggleBtn = document.getElementById('lcoMobileNavToggle');
    var sidebar = document.getElementById('lcoSidebar');
    var overlay = document.getElementById('lcoSidebarOverlay');

    if (!toggleBtn || !sidebar || !overlay) return;

    toggleBtn.addEventListener('click', function () {
      sidebar.classList.toggle('open');
      overlay.classList.toggle('visible');
    });

    overlay.addEventListener('click', closeMobileNav);
  }

  function closeMobileNav() {
    var sidebar = document.getElementById('lcoSidebar');
    var overlay = document.getElementById('lcoSidebarOverlay');
    if (sidebar) sidebar.classList.remove('open');
    if (overlay) overlay.classList.remove('visible');
  }


  /* ══════════════════════════════════════════════
     LOGOUT
     ══════════════════════════════════════════════ */

  function setupLogout() {
    var btn = document.getElementById('lcoLogoutBtn');
    if (btn) {
      btn.addEventListener('click', async function () {
        await LCOAuth.signOut();
        LCOAuth.redirectToLogin();
      });
    }
  }


  /* ══════════════════════════════════════════════
     STAT CARD CLICKS
     ══════════════════════════════════════════════ */

  function setupStatCardClicks() {
    var totalCard = document.getElementById('lcoStatTotal');
    if (totalCard) {
      totalCard.addEventListener('click', function () {
        switchView('customers');
        setFilter('all');
      });
    }
    var activeCard = document.getElementById('lcoStatActive');
    if (activeCard) {
      activeCard.addEventListener('click', function () {
        switchView('customers');
        setFilter('ACTIVE');
      });
    }
    var inactiveCard = document.getElementById('lcoStatInactive');
    if (inactiveCard) {
      inactiveCard.addEventListener('click', function () {
        switchView('customers');
        setFilter('NON_ACTIVE');
      });
    }
    var servicesCard = document.getElementById('lcoStatServices');
    if (servicesCard) {
      servicesCard.addEventListener('click', function () {
        switchView('plans');
      });
    }
  }


  /* ══════════════════════════════════════════════
     LOAD STATS
     ══════════════════════════════════════════════ */

  async function loadStats() {
    try {
      var { data: customersData, error: custError } = await sb.from('customers')
        .select('service_status')
        .eq('lco_id', lcoId);

      if (custError) throw custError;

      var total = customersData.length;
      var active = customersData.filter(function (c) { return c.service_status === 'ACTIVE'; }).length;
      var inactive = customersData.filter(function (c) { return c.service_status !== 'ACTIVE'; }).length;

      document.getElementById('lcoStatTotalValue').textContent = total;
      document.getElementById('lcoStatActiveValue').textContent = active;
      document.getElementById('lcoStatInactiveValue').textContent = inactive;

      // Active service plans count
      var { data: plansData, error: plansError } = await sb.from('service_plans')
        .select('id')
        .eq('lco_id', lcoId)
        .eq('status', 'ACTIVE');

      var servicesEl = document.getElementById('lcoStatServicesValue');
      if (servicesEl) servicesEl.textContent = plansError ? '—' : (plansData || []).length;

    } catch (e) {
      console.error('Load stats error:', e);
      document.getElementById('lcoStatTotalValue').textContent = '—';
      document.getElementById('lcoStatActiveValue').textContent = '—';
      document.getElementById('lcoStatInactiveValue').textContent = '—';
      document.getElementById('lcoStatServicesValue').textContent = '—';
    }
  }


  /* ══════════════════════════════════════════════
     LOAD CUSTOMERS
     ══════════════════════════════════════════════ */

  async function loadCustomers() {
    try {
      var { data, error } = await sb.from('customers')
        .select('*')
        .eq('lco_id', lcoId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      allCustomers = data || [];
      customersLoaded = true;
      customersLoadFailed = false;
      loadRecentCustomers();
      renderCustomersTable();
      if (currentView === 'services') renderServicesSummary();

    } catch (e) {
      console.error('Load customers error:', e);
      customersLoadFailed = true;
      showToast('Failed to load customers.', 'error');
      var errRow = '<tr><td colspan="7" style="text-align:center; padding:32px; color:#DC2626;">Failed to load customers. <button class="lco-quick-btn secondary lco-customers-retry" style="margin-left:8px; padding:4px 12px; font-size:12px;">Retry</button></td></tr>';
      ['lcoCustomersTableBody', 'lcoRecentTableBody'].forEach(function (id) {
        var tb = document.getElementById(id);
        if (tb) tb.innerHTML = errRow;
      });
      document.querySelectorAll('.lco-customers-retry').forEach(function (b) {
        b.addEventListener('click', function () { loadCustomers(); });
      });
      if (currentView === 'services') renderServicesSummary();
    }
  }


  /* ══════════════════════════════════════════════
     RECENT CUSTOMERS (Overview)
     ══════════════════════════════════════════════ */

  function loadRecentCustomers() {
    var tbody = document.getElementById('lcoRecentTableBody');
    if (!tbody) return;

    var recent = allCustomers.slice(0, 5);

    if (recent.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7"><div class="lco-empty"><div class="lco-empty-icon">👤</div><h3>No customers yet</h3><p>Add your first customer to get started.</p><button class="lco-quick-btn primary" onclick="document.getElementById(\'addCustomerModal\').classList.add(\'visible\')">+ Add Customer</button></div></td></tr>';
      return;
    }

    tbody.innerHTML = recent.map(function (cust) {
      return buildCustomerRow(cust);
    }).join('');

    attachCustomerRowListeners(tbody);
  }


  /* ══════════════════════════════════════════════
     CUSTOMERS TABLE
     ══════════════════════════════════════════════ */

  function renderCustomersTable() {
    var tbody = document.getElementById('lcoCustomersTableBody');
    if (!tbody) return;

    var filtered = getFilteredCustomers();

    if (filtered.length === 0) {
      var msg = currentSearch ? 'No customers match your search.' : 'No customers found.';
      tbody.innerHTML = '<tr><td colspan="7"><div class="lco-empty"><div class="lco-empty-icon">🔍</div><h3>' + msg + '</h3>' +
        (currentSearch ? '' : '<button class="lco-quick-btn primary" onclick="document.getElementById(\'addCustomerModal\').classList.add(\'visible\')">+ Add Customer</button>') +
        '</div></td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (cust) {
      return buildCustomerRow(cust);
    }).join('');

    attachCustomerRowListeners(tbody);
  }

  function buildCustomerRow(cust) {
    var row = '<tr data-id="' + cust.id + '">';
    row += '<td data-label="Customer ID"><span class="lco-cust-id">' + esc(cust.customer_id) + '</span></td>';
    row += '<td data-label="Name"><span class="lco-cust-name">' + esc(cust.full_name) + '</span></td>';
    row += '<td data-label="Phone">' + esc(cust.phone) + '</td>';
    row += '<td data-label="Service">' + renderServiceTag(cust.service_type) + '</td>';
    row += '<td data-label="Status">' + renderStatusBadge(cust.service_status) + renderPortalAccessBadge(cust) + '</td>';
    row += '<td data-label="Registered"><span class="lco-date">' + formatDate(cust.created_at) + '</span></td>';
    row += '<td data-label="Action"><button class="lco-view-btn" data-cust-id="' + cust.id + '">View</button></td>';
    row += '</tr>';
    return row;
  }

  function renderPortalAccessBadge(cust) {
    if (cust.user_id || cust.invitation_status === 'ACTIVATED') {
      return ' <span class="lco-badge active" style="font-size:10px; padding:2px 6px;" title="Portal Access Active">✓ Portal</span>';
    } else if (cust.invitation_status === 'INVITED') {
      return ' <span class="lco-badge pending" style="font-size:10px; padding:2px 6px;" title="Activation Email Sent">📩 Invited</span>';
    }
    return '';
  }

  function attachCustomerRowListeners(tbody) {
    tbody.querySelectorAll('.lco-view-btn').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        openCustomerDetail(btn.dataset.custId);
      });
    });
    tbody.querySelectorAll('tr[data-id]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        openCustomerDetail(tr.dataset.id);
      });
    });
  }


  /* ══════════════════════════════════════════════
     SEARCH & FILTER (Customers)
     ══════════════════════════════════════════════ */

  function setupSearch() {
    var searchInput = document.getElementById('lcoSearchInput');
    if (!searchInput) return;

    var debounceTimer;
    searchInput.addEventListener('input', function () {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () {
        currentSearch = searchInput.value.trim().toLowerCase();
        renderCustomersTable();
      }, 250);
    });
  }

  function setupFilters() {
    // Service status filter
    var filterGroup = document.getElementById('lcoFilterGroup');
    if (filterGroup) {
      filterGroup.querySelectorAll('.lco-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          setFilter(btn.dataset.filter);
        });
      });
    }

    // Phase 7: Service category filter
    var serviceCatGroup = document.getElementById('lcoServiceCategoryFilter');
    if (serviceCatGroup) {
      serviceCatGroup.querySelectorAll('.lco-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          currentServiceCatFilter = btn.dataset.serviceCat;
          serviceCatGroup.querySelectorAll('.lco-filter-btn').forEach(function (b) { b.classList.remove('active'); });
          btn.classList.add('active');
          renderCustomersTable();
        });
      });
    }

    // Phase 7: Portal/invitation status filter
    var portalGroup = document.getElementById('lcoPortalStatusFilter');
    if (portalGroup) {
      portalGroup.querySelectorAll('.lco-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          currentPortalFilter = btn.dataset.portalFilter;
          portalGroup.querySelectorAll('.lco-filter-btn').forEach(function (b) { b.classList.remove('active'); });
          btn.classList.add('active');
          renderCustomersTable();
        });
      });
    }
  }

  function setFilter(filter) {
    currentFilter = filter;
    document.querySelectorAll('#lcoFilterGroup .lco-filter-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.filter === filter);
    });
    renderCustomersTable();
  }

  function getFilteredCustomers() {
    return allCustomers.filter(function (cust) {
      // Service status filter (NON_ACTIVE = every status except ACTIVE)
      if (currentFilter === 'NON_ACTIVE') {
        if (cust.service_status === 'ACTIVE') return false;
      } else if (currentFilter !== 'all' && cust.service_status !== currentFilter) return false;

      // Phase 7: Service category filter
      if (currentServiceCatFilter !== 'all' && cust.service_type !== currentServiceCatFilter) return false;

      // Phase 7: Portal/invitation status filter
      if (currentPortalFilter !== 'all') {
        var portalStatus;
        if (cust.user_id || cust.invitation_status === 'ACTIVATED') {
          portalStatus = 'ACTIVATED';
        } else if (cust.invitation_status === 'INVITED') {
          portalStatus = 'INVITED';
        } else {
          portalStatus = 'PENDING';
        }
        if (portalStatus !== currentPortalFilter) return false;
      }

      // Phase 7: Expanded search — covers all key fields
      if (currentSearch) {
        var haystack = [
          cust.customer_id,
          cust.full_name,
          cust.phone,
          cust.email,
          cust.service_type,
          cust.city,
          cust.state,
          cust.pincode,
          cust.plan_name,
          cust.notes,
          cust.service_status
        ].filter(Boolean).join(' ').toLowerCase();
        return haystack.indexOf(currentSearch) !== -1;
      }
      return true;
    });
  }


  /* ══════════════════════════════════════════════
     CUSTOMER DETAIL VIEW
     ══════════════════════════════════════════════ */

  function openCustomerDetail(custId) {
    var cust = allCustomers.find(function (c) { return c.id === custId; });
    if (!cust) {
      showToast('Customer not found.', 'error');
      return;
    }

    currentDetailCustomer = cust;

    // Switch to detail view
    document.querySelectorAll('.lco-view').forEach(function (v) { v.classList.remove('active'); });
    document.getElementById('view-customer-detail').classList.add('active');
    document.querySelectorAll('.lco-nav-item').forEach(function (item) { item.classList.remove('active'); });

    // Header
    document.getElementById('lcoDetailName').textContent = cust.full_name;
    document.getElementById('lcoDetailCustId').textContent = cust.customer_id;
    document.getElementById('lcoDetailStatusBadge').innerHTML = renderStatusBadge(cust.service_status);

    // Personal info
    var personalGrid = document.getElementById('lcoDetailPersonalGrid');
    personalGrid.innerHTML =
      detailField('Customer ID', cust.customer_id) +
      detailField('Full Name', cust.full_name) +
      detailField('Phone', cust.phone) +
      detailField('Email', cust.email) +
      detailField('Address', cust.address, true) +
      detailField('City', cust.city) +
      detailField('State', cust.state) +
      detailField('PIN Code', cust.pincode);

    // Service info
    var serviceGrid = document.getElementById('lcoDetailServiceGrid');
    serviceGrid.innerHTML =
      detailField('Service Type', cust.service_type) +
      detailField('Plan Name', cust.plan_name) +
      detailField('Service Status', cust.service_status) +
      detailField('Connection Date', cust.connection_date ? formatDate(cust.connection_date) : '—');

    // Account info
    var accountGrid = document.getElementById('lcoDetailAccountGrid');
    var activationStatusHtml = '<span class="lco-badge pending">⏳ Pending Activation</span>';
    if (cust.user_id || cust.invitation_status === 'ACTIVATED') {
      activationStatusHtml = '<span class="lco-badge active">✓ Activated</span>';
    } else if (cust.invitation_status === 'INVITED') {
      activationStatusHtml = '<span class="lco-badge pending">📩 Invitation Sent</span>';
    } else if (cust.invitation_status === 'FAILED') {
      activationStatusHtml = '<span class="lco-badge expired">⚠️ Delivery Failed</span>';
    }

    accountGrid.innerHTML =
      detailField('Service Status', cust.service_status) +
      detailFieldHtml('Portal Access', activationStatusHtml) +
      detailField('Invitation Sent', cust.invitation_sent_at ? formatDateFull(cust.invitation_sent_at) : '—') +
      detailField('Created', formatDateFull(cust.created_at));

    // Resend activation email button setup
    var resendBtn = document.getElementById('lcoResendActivationBtn');
    if (resendBtn) {
      if (cust.user_id || cust.invitation_status === 'ACTIVATED') {
        resendBtn.disabled = true;
        resendBtn.textContent = '✓ Account Activated';
      } else if (!cust.email) {
        resendBtn.disabled = true;
        resendBtn.textContent = '📩 Resend Email (No Email Provided)';
      } else {
        resendBtn.disabled = false;
        resendBtn.textContent = '📩 Resend Activation Email';
        resendBtn.onclick = function () {
          triggerCustomerInvitation(cust.id, resendBtn);
        };
      }
    }

    // Notes
    var notesSection = document.getElementById('lcoDetailNotesSection');
    if (cust.notes) {
      notesSection.style.display = 'block';
      document.getElementById('lcoDetailNotes').textContent = cust.notes;
    } else {
      notesSection.style.display = 'none';
    }

    // Phase 5: Render current subscription
    renderCustomerDetailSubscriptions(cust);

    // Phase 7: Render full subscription history
    renderCustomerSubscriptionHistory(cust);

    // Phase 7: Wire Edit Customer button
    var editBtn = document.getElementById('lcoEditCustomerBtn');
    if (editBtn) {
      editBtn.onclick = function () { openEditCustomerModal(cust); };
    }

    // Phase 7: Wire Change Status button
    var changeStatusBtn = document.getElementById('lcoChangeStatusBtn');
    if (changeStatusBtn) {
      changeStatusBtn.onclick = function () { openChangeStatusModal(cust); };
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function triggerCustomerInvitation(custId, btn) {
    if (!sb) return;

    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="lco-spinner"></span> Sending email…';
    }

    try {
      var { data, error } = await sb.functions.invoke('send-customer-invitation', {
        body: { customer_id: custId }
      });

      if (error) throw error;

      if (data && data.ok) {
        showToast('Activation email sent successfully!', 'success');
        await loadCustomers();
        if (currentDetailCustomer) {
          var updated = allCustomers.find(function (c) { return c.id === custId; });
          if (updated) openCustomerDetail(updated.id);
        }
      } else {
        throw new Error(data ? (data.error || 'SMTP2GO delivery failed.') : 'Invitation failed.');
      }
    } catch (err) {
      console.error('Trigger invitation error:', err);
      showToast('Failed to send email: ' + (err.message || ''), 'error');
    } finally {
      if (btn) {
        // Cooldown timer (30 seconds) to prevent spamming
        var cooldown = 30;
        btn.disabled = true;
        var interval = setInterval(function () {
          cooldown--;
          if (cooldown <= 0) {
            clearInterval(interval);
            btn.disabled = false;
            btn.textContent = '📩 Resend Activation Email';
          } else {
            btn.textContent = 'Resend in ' + cooldown + 's';
          }
        }, 1000);
      }
    }
  }

  function detailField(label, value, fullWidth) {
    return '<div class="lco-detail-field' + (fullWidth ? ' full-width' : '') + '">' +
      '<div class="lco-detail-label">' + esc(label) + '</div>' +
      '<div class="lco-detail-value">' + esc(value || '—') + '</div>' +
      '</div>';
  }

  // Same as detailField, but the value is trusted app-generated HTML
  // (e.g. a status badge built from fixed strings) and must NOT be
  // escaped — audit LA-2: the Portal Access badge was run through
  // detailField() and rendered as raw text. Never pass user-entered
  // data through this helper.
  function detailFieldHtml(label, html, fullWidth) {
    return '<div class="lco-detail-field' + (fullWidth ? ' full-width' : '') + '">' +
      '<div class="lco-detail-label">' + esc(label) + '</div>' +
      '<div class="lco-detail-value">' + (html || '—') + '</div>' +
      '</div>';
  }

  // Back button
  var backBtn = document.getElementById('lcoDetailBack');
  if (backBtn) {
    backBtn.addEventListener('click', function () {
      switchView('customers');
    });
  }


  /* ══════════════════════════════════════════════
     PHASE 5: SERVICE PLANS LOGIC
     ══════════════════════════════════════════════ */

  async function loadPlans() {
    try {
      var { data, error } = await sb.from('service_plans')
        .select('*')
        .eq('lco_id', lcoId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      allPlans = data || [];
      updatePlanStats();
      renderPlansGrid();

    } catch (e) {
      console.error('Load plans error:', e);
      showToast('Failed to load service plans.', 'error');
      var grid = document.getElementById('lcoPlansGrid');
      if (grid) {
        grid.innerHTML = '<div class="lco-empty" style="grid-column: 1 / -1;"><div class="lco-empty-icon">⚠️</div><h3>Failed to load service plans.</h3><p>Please try again.</p><button class="lco-quick-btn secondary" id="lcoPlansRetryBtn">Retry</button></div>';
        var rb = document.getElementById('lcoPlansRetryBtn');
        if (rb) rb.addEventListener('click', function () { loadPlans(); });
      }
    }
  }

  function updatePlanStats() {
    var total = allPlans.length;
    var active = allPlans.filter(function (p) { return p.status === 'ACTIVE'; }).length;
    var broadband = allPlans.filter(function (p) { return p.service_type === 'Broadband' || p.service_type === 'Both'; }).length;
    var cable = allPlans.filter(function (p) { return p.service_type === 'Cable TV' || p.service_type === 'Both'; }).length;

    var totalEl = document.getElementById('lcoPlanStatTotal');
    if (totalEl) totalEl.textContent = total;

    var activeEl = document.getElementById('lcoPlanStatActive');
    if (activeEl) activeEl.textContent = active;

    var bbEl = document.getElementById('lcoPlanStatBroadband');
    if (bbEl) bbEl.textContent = broadband;

    var cableEl = document.getElementById('lcoPlanStatCable');
    if (cableEl) cableEl.textContent = cable;
  }

  function renderPlansGrid() {
    var container = document.getElementById('lcoPlansGrid');
    if (!container) return;

    var filtered = getFilteredPlans();

    if (filtered.length === 0) {
      // Distinguish "no plans exist at all" from "the current search/filters
      // match nothing" — claiming no plans were created when a filter (e.g.
      // Cable TV) produced the empty result is simply false.
      var filtersActive = !!currentPlanSearch || currentPlanFilterType !== 'all' || currentPlanFilterStatus !== 'all';
      var msg, sub;
      if (allPlans.length === 0 && !filtersActive) {
        msg = 'No service plans created yet.';
        sub = 'Create your first Broadband or Cable TV plan to start subscribing customers.';
      } else if (currentPlanSearch) {
        msg = 'No plans match your search.';
        sub = 'Try a different search term, or clear the search to see all plans.';
      } else {
        msg = 'No plans match the current filters.';
        sub = 'Try a different service type or status filter to see more plans.';
      }
      container.innerHTML = '<div class="lco-empty" style="grid-column: 1 / -1;"><div class="lco-empty-icon">📦</div><h3>' + msg + '</h3><p>' + sub + '</p><button class="lco-quick-btn primary" data-action="add-plan">+ Create Plan</button></div>';

      container.querySelectorAll('[data-action="add-plan"]').forEach(function (btn) {
        btn.addEventListener('click', function () { openPlanModal(); });
      });
      return;
    }

    container.innerHTML = filtered.map(function (plan) {
      var isInactive = plan.status === 'INACTIVE';
      var durationStr = plan.duration + ' ' + plan.duration_unit.toLowerCase();

      var featuresHtml = '';
      if (plan.service_type === 'Broadband' || plan.service_type === 'Both') {
        if (plan.speed_mbps) {
          featuresHtml += '<div class="lco-plan-feature-item"><span class="lco-plan-feature-icon">⚡</span> <strong>' + plan.speed_mbps + ' Mbps</strong> Speed</div>';
        }
        featuresHtml += '<div class="lco-plan-feature-item"><span class="lco-plan-feature-icon">📊</span> ' + (plan.data_limit_gb ? plan.data_limit_gb + ' GB Data' : 'Unlimited Data') + '</div>';
      }

      if (plan.service_type === 'Cable TV' || plan.service_type === 'Both') {
        if (plan.package_type) {
          featuresHtml += '<div class="lco-plan-feature-item"><span class="lco-plan-feature-icon">📺</span> ' + esc(plan.package_type) + '</div>';
        }
        if (plan.channel_count) {
          featuresHtml += '<div class="lco-plan-feature-item"><span class="lco-plan-feature-icon">📡</span> ' + plan.channel_count + ' Channels</div>';
        }
      }

      return '<div class="lco-plan-card' + (isInactive ? ' inactive' : '') + '" data-plan-id="' + plan.id + '">' +
        '<div>' +
        '<div class="lco-plan-header">' +
        '<div>' +
        '<div class="lco-plan-title">' + esc(plan.name) + '</div>' +
        '<div style="margin-top:4px;">' + renderServiceTag(plan.service_type) + '</div>' +
        '</div>' +
        '<div>' + renderStatusBadge(plan.status) + '</div>' +
        '</div>' +

        '<div class="lco-plan-price-wrap">' +
        '<span class="lco-plan-price">₹' + plan.price + '</span>' +
        '<span class="lco-plan-duration">/ ' + durationStr + '</span>' +
        '</div>' +

        (plan.description ? '<div class="lco-plan-desc">' + esc(plan.description) + '</div>' : '') +

        '<div class="lco-plan-features">' + featuresHtml + '</div>' +
        '</div>' +

        '<div class="lco-plan-actions">' +
        '<button class="lco-plan-btn edit-plan-btn" data-id="' + plan.id + '">Edit</button>' +
        '<button class="lco-plan-btn primary toggle-plan-btn" data-id="' + plan.id + '" data-status="' + plan.status + '">' +
        (isInactive ? 'Activate' : 'Deactivate') +
        '</button>' +
        '</div>' +
        '</div>';
    }).join('');

    // Attach click handlers
    container.querySelectorAll('.edit-plan-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var plan = allPlans.find(function (p) { return p.id === btn.dataset.id; });
        if (plan) openPlanModal(plan);
      });
    });

    container.querySelectorAll('.toggle-plan-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        togglePlanStatus(btn.dataset.id, btn.dataset.status);
      });
    });
  }

  function setupPlanListeners() {
    // Toolbar search & filters
    var searchInput = document.getElementById('lcoPlanSearchInput');
    if (searchInput) {
      var timer;
      searchInput.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          currentPlanSearch = searchInput.value.trim().toLowerCase();
          renderPlansGrid();
        }, 250);
      });
    }

    var typeFilterGroup = document.getElementById('lcoPlanTypeFilterGroup');
    if (typeFilterGroup) {
      typeFilterGroup.querySelectorAll('.lco-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          currentPlanFilterType = btn.dataset.planType;
          typeFilterGroup.querySelectorAll('.lco-filter-btn').forEach(function (b) { b.classList.remove('active'); });
          btn.classList.add('active');
          renderPlansGrid();
        });
      });
    }

    var statusFilterGroup = document.getElementById('lcoPlanStatusFilterGroup');
    if (statusFilterGroup) {
      statusFilterGroup.querySelectorAll('.lco-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          currentPlanFilterStatus = btn.dataset.planStatus;
          statusFilterGroup.querySelectorAll('.lco-filter-btn').forEach(function (b) { b.classList.remove('active'); });
          btn.classList.add('active');
          renderPlansGrid();
        });
      });
    }

    // Modal open buttons
    document.querySelectorAll('[data-action="add-plan"]').forEach(function (btn) {
      btn.addEventListener('click', function () { openPlanModal(); });
    });

    // Form logic inside modal
    var modal = document.getElementById('planModal');
    var cancelBtn = document.getElementById('planCancelBtn');
    var form = document.getElementById('planForm');
    var serviceTypeSelect = document.getElementById('planServiceType');

    if (serviceTypeSelect) {
      serviceTypeSelect.addEventListener('change', updatePlanModalFields);
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        modal.classList.remove('visible');
        form.reset();
      });
    }

    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        savePlan();
      });
    }
  }

  function updatePlanModalFields() {
    var type = document.getElementById('planServiceType').value;
    var bbFields = document.getElementById('broadbandFields');
    var cableFields = document.getElementById('cableFields');

    if (type === 'Broadband') {
      bbFields.style.display = 'grid';
      cableFields.style.display = 'none';
    } else if (type === 'Cable TV') {
      bbFields.style.display = 'none';
      cableFields.style.display = 'grid';
    } else if (type === 'Both') {
      bbFields.style.display = 'grid';
      cableFields.style.display = 'grid';
    } else {
      bbFields.style.display = 'none';
      cableFields.style.display = 'none';
    }
  }

  function openPlanModal(plan) {
    var modal = document.getElementById('planModal');
    var form = document.getElementById('planForm');
    var title = document.getElementById('planModalTitle');
    var editId = document.getElementById('planEditId');

    form.reset();

    if (plan) {
      title.textContent = 'Edit Service Plan';
      editId.value = plan.id;
      document.getElementById('planName').value = plan.name;
      document.getElementById('planServiceType').value = plan.service_type;
      document.getElementById('planPrice').value = plan.price;
      document.getElementById('planDuration').value = plan.duration;
      document.getElementById('planDurationUnit').value = plan.duration_unit;
      document.getElementById('planSpeed').value = plan.speed_mbps || '';
      document.getElementById('planDataLimit').value = plan.data_limit_gb || '';
      document.getElementById('planPackageType').value = plan.package_type || 'Base Pack';
      document.getElementById('planChannelCount').value = plan.channel_count || '';
      document.getElementById('planDescription').value = plan.description || '';
      document.getElementById('planStatus').value = plan.status;
    } else {
      title.textContent = 'Create Service Plan';
      editId.value = '';
      document.getElementById('planStatus').value = 'ACTIVE';
    }

    updatePlanModalFields();
    modal.classList.add('visible');
  }

  async function savePlan() {
    var editId = document.getElementById('planEditId').value;
    var name = document.getElementById('planName').value.trim();
    var serviceType = document.getElementById('planServiceType').value;
    var price = parseFloat(document.getElementById('planPrice').value);
    var duration = parseInt(document.getElementById('planDuration').value) || 1;
    var durationUnit = document.getElementById('planDurationUnit').value;
    var speed = parseInt(document.getElementById('planSpeed').value) || null;
    var dataLimit = parseInt(document.getElementById('planDataLimit').value) || null;
    var packageType = document.getElementById('planPackageType').value;
    var channelCount = parseInt(document.getElementById('planChannelCount').value) || null;
    var description = document.getElementById('planDescription').value.trim();
    var status = document.getElementById('planStatus').value;

    var nameErr = document.getElementById('planName-error');
    var priceErr = document.getElementById('planPrice-error');
    if (nameErr) nameErr.classList.toggle('visible', !name);
    if (priceErr) priceErr.classList.toggle('visible', isNaN(price) || price < 0);
    if (!name || isNaN(price) || price < 0) {
      showToast('Please fill in required plan details.', 'error');
      return;
    }

    var btn = document.getElementById('planConfirmBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="lco-spinner"></span> Saving…';

    try {
      var planData = {
        lco_id: lcoId,
        name: name,
        service_type: serviceType,
        price: price,
        duration: duration,
        duration_unit: durationUnit,
        speed_mbps: (serviceType === 'Broadband' || serviceType === 'Both') ? speed : null,
        data_limit_gb: (serviceType === 'Broadband' || serviceType === 'Both') ? dataLimit : null,
        package_type: (serviceType === 'Cable TV' || serviceType === 'Both') ? packageType : null,
        channel_count: (serviceType === 'Cable TV' || serviceType === 'Both') ? channelCount : null,
        description: description || null,
        status: status
      };

      if (editId) {
        var { error } = await sb.from('service_plans')
          .update(planData)
          .eq('id', editId)
          .eq('lco_id', lcoId);

        if (error) throw error;
        showToast('Plan updated successfully!', 'success');
      } else {
        var { error: insertError } = await sb.from('service_plans')
          .insert(planData);

        if (insertError) throw insertError;
        showToast('Plan created successfully!', 'success');
      }

      document.getElementById('planModal').classList.remove('visible');
      document.getElementById('planForm').reset();
      await loadPlans();
      await loadStats();

    } catch (e) {
      console.error('Save plan error:', e);
      showToast('Failed to save plan. ' + (e.message || ''), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save Plan';
    }
  }

  async function togglePlanStatus(planId, currentStatus) {
    var newStatus = currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      var { error } = await sb.from('service_plans')
        .update({ status: newStatus })
        .eq('id', planId)
        .eq('lco_id', lcoId);

      if (error) throw error;

      showToast('Plan status changed to ' + newStatus, 'success');
      await loadPlans();
      await loadStats();
    } catch (e) {
      console.error('Toggle plan error:', e);
      showToast('Failed to update status.', 'error');
    }
  }

  function getFilteredPlans() {
    return allPlans.filter(function (p) {
      if (currentPlanFilterType !== 'all' && p.service_type !== currentPlanFilterType) return false;
      if (currentPlanFilterStatus !== 'all' && p.status !== currentPlanFilterStatus) return false;
      if (currentPlanSearch) {
        var text = [p.name, p.service_type, p.price, p.description,
          p.speed_mbps ? (p.speed_mbps + ' Mbps') : '', p.speed_mbps,
          p.package_type, p.channel_count, p.data_limit_gb
        ].filter(Boolean).join(' ').toLowerCase();
        return text.indexOf(currentPlanSearch) !== -1;
      }
      return true;
    });
  }


  /* ══════════════════════════════════════════════
     PHASE 5: CUSTOMER SUBSCRIPTIONS LOGIC
     ══════════════════════════════════════════════ */

  async function loadSubscriptions() {
    try {
      var { data, error } = await sb.from('customer_subscriptions')
        .select('*, service_plans(*)')
        .eq('lco_id', lcoId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      allSubscriptions = data || [];
      subscriptionsLoadFailed = false;

    } catch (e) {
      console.error('Load subscriptions error:', e);
      subscriptionsLoadFailed = true;
      var subErrHtml = '<div class="lco-sub-card" style="border-color:#FCA5A5;"><strong style="color:#DC2626;">Failed to load subscriptions.</strong><div style="font-size:13px; color:var(--slate); margin-top:2px;">This is a loading error, not an empty subscription. Please refresh and try again.</div></div>';
      var c1 = document.getElementById('lcoDetailSubscriptionContent');
      if (c1) c1.innerHTML = subErrHtml;
      var c2 = document.getElementById('lcoSubHistoryContent');
      if (c2) c2.innerHTML = '<div style="font-size:14px; color:#DC2626; padding:8px 0;">Failed to load subscription history.</div>';
    }
  }

  function setupSubscriptionModal() {
    var modal = document.getElementById('subscriptionModal');
    var form = document.getElementById('subForm');
    var cancelBtn = document.getElementById('subCancelBtn');
    var assignBtn = document.getElementById('lcoAssignSubBtn');
    var planSelect = document.getElementById('subPlanSelect');

    if (assignBtn) {
      assignBtn.addEventListener('click', function () {
        if (currentDetailCustomer) openSubscriptionModal(currentDetailCustomer);
      });
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        modal.classList.remove('visible');
        form.reset();
      });
    }

    if (planSelect) {
      planSelect.addEventListener('change', function () {
        autoCalculateExpiryDate();
      });
    }

    var startDateInput = document.getElementById('subStartDate');
    if (startDateInput) {
      startDateInput.addEventListener('change', function () {
        autoCalculateExpiryDate();
      });
    }

    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        saveSubscription();
      });
    }
  }

  function openSubscriptionModal(customer) {
    var modal = document.getElementById('subscriptionModal');
    var form = document.getElementById('subForm');
    form.reset();

    document.getElementById('subCustomerId').value = customer.id;
    document.getElementById('subCustomerName').value = customer.full_name + ' (' + customer.customer_id + ')';

    // Populate active plans dropdown
    var select = document.getElementById('subPlanSelect');
    var activePlans = allPlans.filter(function (p) { return p.status === 'ACTIVE'; });

    if (activePlans.length === 0) {
      select.innerHTML = '<option value="">No active plans available. Create a plan first!</option>';
    } else {
      select.innerHTML = '<option value="">Select a service plan</option>' +
        activePlans.map(function (p) {
          return '<option value="' + p.id + '">' + esc(p.name) + ' — ₹' + p.price + ' (' + p.service_type + ' / ' + p.duration + ' ' + p.duration_unit + ')</option>';
        }).join('');
    }

    // Default start date = today
    var today = localDateStr();
    document.getElementById('subStartDate').value = today;
    document.getElementById('subStatus').value = 'ACTIVE';

    modal.classList.add('visible');
  }

  function autoCalculateExpiryDate() {
    var planId = document.getElementById('subPlanSelect').value;
    var startDateStr = document.getElementById('subStartDate').value;

    if (!planId || !startDateStr) return;

    var plan = allPlans.find(function (p) { return p.id === planId; });
    if (!plan) return;

    var start = parseLocalDate(startDateStr);
    var end = new Date(start);

    if (plan.duration_unit === 'DAYS') {
      end.setDate(end.getDate() + plan.duration);
    } else if (plan.duration_unit === 'YEARS') {
      end.setFullYear(end.getFullYear() + plan.duration);
    } else { // MONTHS
      end.setMonth(end.getMonth() + plan.duration);
    }

    document.getElementById('subEndDate').value = localDateStr(end);
  }

  async function saveSubscription() {
    var customerId = document.getElementById('subCustomerId').value;
    var planId = document.getElementById('subPlanSelect').value;
    var startDate = document.getElementById('subStartDate').value;
    var endDate = document.getElementById('subEndDate').value;
    var status = document.getElementById('subStatus').value;
    var notes = document.getElementById('subNotes').value.trim();

    if (!customerId || !planId || !startDate || !endDate) {
      showToast('Please fill in all required subscription fields.', 'error');
      return;
    }

    var btn = document.getElementById('subConfirmBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="lco-spinner"></span> Confirming…';

    try {
      var plan = allPlans.find(function (p) { return p.id === planId; });

      // m5: End any other ACTIVE subscription first when the new one is ACTIVE
      if (status === 'ACTIVE') {
        var { error: expireErr } = await sb.from('customer_subscriptions')
          .update({ status: 'EXPIRED', end_date: localDateStr() })
          .eq('customer_id', customerId)
          .eq('lco_id', lcoId)
          .eq('status', 'ACTIVE');
        if (expireErr) throw expireErr;
      }

      // Insert customer subscription
      var { data: newSub, error: subError } = await sb.from('customer_subscriptions')
        .insert({
          lco_id: lcoId,
          customer_id: customerId,
          plan_id: planId,
          start_date: startDate,
          end_date: endDate,
          status: status,
          notes: notes || null
        })
        .select()
        .single();

      if (subError) throw subError;

      // Update customer table service fields to match the effective plan.
      // Customer stays ACTIVE only if an ACTIVE subscription actually remains.
      if (plan) {
        var { data: activeSubs } = await sb.from('customer_subscriptions')
          .select('*, service_plans(*)')
          .eq('customer_id', customerId)
          .eq('lco_id', lcoId)
          .eq('status', 'ACTIVE');
        var hasActive = !!(activeSubs && activeSubs.length);
        var effectivePlan = plan;
        if (hasActive && status !== 'ACTIVE' && activeSubs[0] && activeSubs[0].service_plans) {
          effectivePlan = activeSubs[0].service_plans;
        }
        var { error: custErr } = await sb.from('customers')
          .update({
            service_type: effectivePlan.service_type,
            plan_name: effectivePlan.name,
            service_status: hasActive ? 'ACTIVE' : 'INACTIVE'
          })
          .eq('id', customerId);

        if (custErr) {
          // Compensating rollback: remove the just-inserted subscription
          if (newSub && newSub.id) {
            await sb.from('customer_subscriptions').delete().eq('id', newSub.id);
          }
          showToast('Failed to assign subscription: customer record could not be updated. The assignment was rolled back.', 'error');
          return;
        }
      }

      showToast('Subscription assigned successfully!', 'success');

      document.getElementById('subscriptionModal').classList.remove('visible');
      document.getElementById('subForm').reset();

      await loadSubscriptions();
      await loadCustomers();

      // Refresh customer detail view if open
      if (currentDetailCustomer && currentDetailCustomer.id === customerId) {
        var updatedCust = allCustomers.find(function (c) { return c.id === customerId; });
        if (updatedCust) openCustomerDetail(updatedCust.id);
      }

    } catch (e) {
      console.error('Save subscription error:', e);
      showToast('Failed to assign subscription. ' + (e.message || ''), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Confirm Subscription';
    }
  }

  function renderCustomerDetailSubscriptions(customer) {
    // Renders ONLY the "Current Subscription & Plan" section (active sub)
    var container = document.getElementById('lcoDetailSubscriptionContent');
    if (!container) return;

    if (subscriptionsLoadFailed) {
      container.innerHTML = '<div class="lco-sub-card" style="border-color:#FCA5A5;"><strong style="color:#DC2626;">Failed to load subscriptions.</strong><div style="font-size:13px; color:var(--slate); margin-top:2px;">This is a loading error, not an empty subscription. Please refresh and try again.</div></div>';
      return;
    }

    var subs = allSubscriptions.filter(function (s) { return s.customer_id === customer.id; });

    if (subs.length === 0) {
      container.innerHTML = '<div class="lco-sub-card"><div style="display:flex; align-items:center; justify-content:space-between;"><div><strong>No Active Subscription</strong><div style="font-size:13px; color:var(--slate); margin-top:2px;">This customer does not have any plan assigned yet.</div></div><button class="lco-quick-btn primary" onclick="document.getElementById(\'lcoAssignSubBtn\').click()">+ Assign Plan</button></div></div>';
      return;
    }

    var activeSub = subs.find(function (s) { return s.status === 'ACTIVE'; }) || subs[0];
    var plan = activeSub.service_plans;

    var html = '<div class="lco-sub-card">' +
      '<div class="lco-sub-header">' +
      '<div>' +
      '<div class="lco-sub-plan-name">' + esc(plan ? plan.name : (customer.plan_name || 'Custom Subscription')) + '</div>' +
      '<div style="margin-top:4px;">' + renderServiceTag(plan ? plan.service_type : customer.service_type) + '</div>' +
      '</div>' +
      '<div>' + renderStatusBadge(activeSub.status) + '</div>' +
      '</div>' +

      '<div class="lco-detail-grid" style="margin-top:14px;">' +
      detailField('Price', plan ? '\u20b9' + plan.price + ' / ' + plan.duration + ' ' + plan.duration_unit.toLowerCase() : '\u2014') +
      detailField('Speed / Channels', plan ? (plan.speed_mbps ? plan.speed_mbps + ' Mbps' : (plan.channel_count ? plan.channel_count + ' Channels' : '\u2014')) : '\u2014') +
      detailField('Start Date', formatDate(activeSub.start_date)) +
      detailField('Expiry / End Date', formatDate(activeSub.end_date)) +
      '</div>' +

      (activeSub.notes ? '<div style="margin-top:10px; font-size:13px; color:var(--slate);">Notes: ' + esc(activeSub.notes) + '</div>' : '') +
      '</div>';

    container.innerHTML = html;
  }

  function renderCustomerSubscriptionHistory(customer) {
    // Phase 7: Renders ALL subscriptions including historical ones
    var container = document.getElementById('lcoSubHistoryContent');
    if (!container) return;

    if (subscriptionsLoadFailed) {
      container.innerHTML = '<div style="font-size:14px; color:#DC2626; padding:8px 0;">Failed to load subscription history.</div>';
      return;
    }

    var subs = allSubscriptions.filter(function (s) { return s.customer_id === customer.id; });

    // Sort: active first, then by start_date descending
    subs.sort(function (a, b) {
      if (a.status === 'ACTIVE' && b.status !== 'ACTIVE') return -1;
      if (b.status === 'ACTIVE' && a.status !== 'ACTIVE') return 1;
      return new Date(b.start_date) - new Date(a.start_date);
    });

    if (subs.length === 0) {
      container.innerHTML = '<div style="font-size:14px; color:var(--slate); padding:8px 0;">No subscription history found.</div>';
      return;
    }

    var html = subs.map(function (sub, idx) {
      var plan = sub.service_plans;
      var isActive = sub.status === 'ACTIVE';
      var borderStyle = isActive ? 'border-left: 3px solid var(--teal);' : '';

      return '<div class="lco-sub-card" style="margin-top:' + (idx === 0 ? '0' : '10') + 'px; ' + borderStyle + '">' +
        '<div class="lco-sub-header">' +
        '<div>' +
        '<div class="lco-sub-plan-name">' + esc(plan ? plan.name : (sub.notes || 'Subscription')) + '</div>' +
        '<div style="margin-top:4px;">' + renderServiceTag(plan ? plan.service_type : customer.service_type) + '</div>' +
        '</div>' +
        '<div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px;">' +
        renderStatusBadge(sub.status) +
        (isActive ? '<span style="font-size:10px; color:var(--teal-dark); font-weight:600; text-transform:uppercase; letter-spacing:0.05em;">&#10003; Current</span>' : '') +
        '</div>' +
        '</div>' +
        '<div class="lco-detail-grid" style="margin-top:10px;">' +
        detailField('Plan Price', plan ? '\u20b9' + plan.price + ' / ' + plan.duration + ' ' + plan.duration_unit.toLowerCase() : '\u2014') +
        detailField('Speed / Channels', plan ? (plan.speed_mbps ? plan.speed_mbps + ' Mbps' : (plan.channel_count ? plan.channel_count + ' Channels' : '\u2014')) : '\u2014') +
        detailField('Start Date', formatDate(sub.start_date)) +
        detailField('End Date', formatDate(sub.end_date)) +
        '</div>' +
        (sub.notes ? '<div style="margin-top:8px; font-size:12px; color:var(--slate);">Notes: ' + esc(sub.notes) + '</div>' : '') +
        '</div>';
    }).join('');

    container.innerHTML = html;
  }


  /* ══════════════════════════════════════════════
     SERVICES SUMMARY VIEW
     ══════════════════════════════════════════════ */

  function renderServicesSummary() {
    if (!customersLoaded) {
      ['lcoServiceCableCount', 'lcoServiceBroadbandCount', 'lcoServiceBothCount', 'lcoServiceOtherCount'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.textContent = '…';
      });
      var sg = document.getElementById('lcoServiceStatusGrid');
      if (sg) sg.innerHTML = '<div style="font-size:14px; color:var(--slate); padding:8px 0;">' + (customersLoadFailed ? 'Failed to load customer data.' : 'Loading customer data…') + '</div>';
      return;
    }
    var cableCount = 0;
    var broadbandCount = 0;
    var bothCount = 0;
    var otherCount = 0;

    allCustomers.forEach(function (c) {
      if (c.service_status !== 'ACTIVE') return;
      switch (c.service_type) {
        case 'Cable TV': cableCount++; break;
        case 'Broadband': broadbandCount++; break;
        case 'Both': bothCount++; break;
        default: otherCount++; break;
      }
    });

    document.getElementById('lcoServiceCableCount').textContent = cableCount;
    document.getElementById('lcoServiceBroadbandCount').textContent = broadbandCount;
    document.getElementById('lcoServiceBothCount').textContent = bothCount;
    document.getElementById('lcoServiceOtherCount').textContent = otherCount;

    // Service status breakdown
    var activeCount = allCustomers.filter(function (c) { return c.service_status === 'ACTIVE'; }).length;
    var inactiveCount = allCustomers.filter(function (c) { return c.service_status === 'INACTIVE'; }).length;
    var suspendedCount = allCustomers.filter(function (c) { return c.service_status === 'SUSPENDED'; }).length;
    var disconnectedCount = allCustomers.filter(function (c) { return c.service_status === 'DISCONNECTED'; }).length;

    var statusGrid = document.getElementById('lcoServiceStatusGrid');
    if (statusGrid) {
      statusGrid.innerHTML =
        '<div class="lco-detail-field"><div class="lco-detail-label">Active</div><div class="lco-detail-value">' + activeCount + '</div></div>' +
        '<div class="lco-detail-field"><div class="lco-detail-label">Inactive</div><div class="lco-detail-value">' + inactiveCount + '</div></div>' +
        '<div class="lco-detail-field"><div class="lco-detail-label">Suspended</div><div class="lco-detail-value">' + suspendedCount + '</div></div>' +
        '<div class="lco-detail-field"><div class="lco-detail-label">Disconnected</div><div class="lco-detail-value">' + disconnectedCount + '</div></div>';
    }
  }


  /* ══════════════════════════════════════════════
     NOTIFICATIONS
     ══════════════════════════════════════════════ */

  /* ══════════════════════════════════════════════
     NOTIFICATIONS & PREFERENCES (Phase 11 Batch 1)
     ══════════════════════════════════════════════ */

  var notifCategoryFilter = 'ALL';
  var notifStatusFilter = 'ALL';
  var notifPreferencesCache = [];

  function formatTimeAgo(dateStr) {
    if (!dateStr) return '—';
    var d = new Date(dateStr);
    var now = new Date();
    var diffMs = now - d;
    var diffSec = Math.floor(diffMs / 1000);
    var diffMin = Math.floor(diffSec / 60);
    var diffHr = Math.floor(diffMin / 60);
    var diffDay = Math.floor(diffHr / 24);

    if (diffSec < 60) return 'Just now';
    if (diffMin < 60) return diffMin + 'm ago';
    if (diffHr < 24) return diffHr + 'h ago';
    if (diffDay === 1) return 'Yesterday';
    if (diffDay < 7) return diffDay + 'd ago';
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function getCategoryMeta(cat) {
    switch (cat) {
      case 'ACCOUNT': return { label: 'Account', icon: '👤' };
      case 'SERVICE_REQUEST': return { label: 'Service Request', icon: '🛠️' };
      case 'PAYMENT': return { label: 'Payment', icon: '💳' };
      case 'ANNOUNCEMENT': return { label: 'Announcement', icon: '📢' };
      case 'SYSTEM': return { label: 'System', icon: '🔧' };
      case 'CUSTOMER_ACTIVITY': return { label: 'Customer Activity', icon: '👥' };
      case 'TECHNICIAN_ACTIVITY': return { label: 'Technician Activity', icon: '👷' };
      default: return { label: 'General', icon: '💬' };
    }
  }

  function setupNotificationCenterListeners() {
    var catGroup = document.getElementById('lcoNotifCategoryFilter');
    if (catGroup) {
      catGroup.querySelectorAll('.lco-filter-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
          catGroup.querySelectorAll('.lco-filter-btn').forEach(function(b) { b.classList.remove('active'); });
          btn.classList.add('active');
          notifCategoryFilter = btn.dataset.cat || 'ALL';
          loadNotifications();
        });
      });
    }

    var statusGroup = document.getElementById('lcoNotifStatusFilter');
    if (statusGroup) {
      statusGroup.querySelectorAll('.lco-filter-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
          statusGroup.querySelectorAll('.lco-filter-btn').forEach(function(b) { b.classList.remove('active'); });
          btn.classList.add('active');
          notifStatusFilter = btn.dataset.status || 'ALL';
          loadNotifications();
        });
      });
    }

    var markAllBtn = document.getElementById('lcoMarkAllReadBtn');
    if (markAllBtn) {
      markAllBtn.addEventListener('click', markAllNotificationsRead);
    }

    var togglePrefBtn = document.getElementById('lcoTogglePrefBtn');
    var closePrefBtn = document.getElementById('lcoClosePrefBtn');
    var prefCard = document.getElementById('lcoNotifPrefCard');
    if (togglePrefBtn && prefCard) {
      togglePrefBtn.addEventListener('click', function() {
        var isHidden = prefCard.style.display === 'none';
        prefCard.style.display = isHidden ? 'block' : 'none';
        if (isHidden) loadNotificationPreferences();
      });
    }
    if (closePrefBtn && prefCard) {
      closePrefBtn.addEventListener('click', function() {
        prefCard.style.display = 'none';
      });
    }

    var savePrefBtn = document.getElementById('lcoSavePrefBtn');
    if (savePrefBtn) {
      savePrefBtn.addEventListener('click', saveNotificationPreferences);
    }

    setupNotifSubTabs();
    setupBroadcastModals();
  }

  async function loadNotifications(append) {
    var container = document.getElementById('lcoNotifList');
    if (!container) return;
    if (!append) notifOffset = 0;

    try {
      var query = sb.from('notifications')
        .select('*')
        .eq('lco_id', lcoId)
        .eq('recipient_role', 'LCO_ADMIN')
        .is('customer_id', null)
        .is('technician_id', null);

      if (notifCategoryFilter !== 'ALL') {
        query = query.eq('category', notifCategoryFilter);
      }
      if (notifStatusFilter === 'UNREAD') {
        query = query.eq('is_read', false);
      } else if (notifStatusFilter === 'READ') {
        query = query.eq('is_read', true);
      }

      var { data, error } = await query.order('created_at', { ascending: false }).range(notifOffset, notifOffset + 49);

      if (error) throw error;

      var notifications = data || [];
      notifHasMore = notifications.length === 50;
      notifOffset += notifications.length;

      // Update total unread badge
      var { count: unreadCount } = await sb.from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('lco_id', lcoId)
        .eq('recipient_role', 'LCO_ADMIN')
        .is('customer_id', null)
        .is('technician_id', null)
        .eq('is_read', false);

      var badge = document.getElementById('lcoNotifCount');
      if (badge) {
        badge.textContent = unreadCount || 0;
        badge.style.display = (unreadCount && unreadCount > 0) ? '' : 'none';
      }

      var itemsHtml = notifications.map(function (notif) {
        var catMeta = getCategoryMeta(notif.category);
        return '<div class="lco-notif-item' + (notif.is_read ? '' : ' unread') + '" data-notif-id="' + notif.id + '">' +
          '<div class="lco-notif-dot' + (notif.is_read ? ' read' : '') + '"></div>' +
          '<span class="lco-notif-icon">' + catMeta.icon + '</span>' +
          '<div class="lco-notif-body">' +
          '<div class="lco-notif-title">' + esc(notif.title) +
          '<span class="lco-notif-cat-badge cat-' + (notif.category || 'SYSTEM') + '">' + esc(catMeta.label) + '</span>' +
          '</div>' +
          '<div class="lco-notif-message">' + esc(notif.message) + '</div>' +
          '<div class="lco-notif-time">' + formatTimeAgo(notif.created_at) + ' \u2022 ' + formatDateFull(notif.created_at) + '</div>' +
          '</div>' +
          '</div>';
      }).join('');

      var loadMoreHtml = notifHasMore
        ? '<div id="lcoNotifLoadMoreWrap" style="text-align:center; padding:8px;"><button class="lco-quick-btn secondary" id="lcoNotifLoadMoreBtn">Load more</button></div>'
        : '';

      if (append) {
        var oldWrap = document.getElementById('lcoNotifLoadMoreWrap');
        if (oldWrap) oldWrap.remove();
        container.insertAdjacentHTML('beforeend', itemsHtml + loadMoreHtml);
      } else if (notifications.length === 0) {
        container.innerHTML = '<div class="lco-empty"><div class="lco-empty-icon">\uD83D\uDD14</div><h3>No notifications found</h3><p>You\'re all caught up!</p></div>';
        return;
      } else {
        container.innerHTML = itemsHtml + loadMoreHtml;
      }

      var moreBtn = document.getElementById('lcoNotifLoadMoreBtn');
      if (moreBtn) moreBtn.addEventListener('click', function () { loadNotifications(true); });

      container.querySelectorAll('.lco-notif-item.unread').forEach(function (item) {
        if (item.dataset.readListener) return;
        item.dataset.readListener = '1';
        item.addEventListener('click', function () {
          markNotificationRead(item.dataset.notifId, item);
        });
      });

    } catch (e) {
      console.error('Load notifications error:', e);
      container.innerHTML = '<div class="lco-empty"><div class="lco-empty-icon">\u26A0\uFE0F</div><h3>Unable to load notifications</h3><button class="lco-quick-btn secondary" id="lcoNotifRetryBtn" style="margin-top:12px;">Retry</button></div>';
      var retryBtn = document.getElementById('lcoNotifRetryBtn');
      if (retryBtn) retryBtn.addEventListener('click', function () { loadNotifications(); });
    }
  }

  async function markNotificationRead(notifId, itemEl) {
    try {
      var { error } = await sb.from('notifications')
        .update({ is_read: true })
        .eq('id', notifId)
        .eq('recipient_role', 'LCO_ADMIN');

      if (error) throw error;

      if (itemEl) {
        itemEl.classList.remove('unread');
        var dot = itemEl.querySelector('.lco-notif-dot');
        if (dot) dot.classList.add('read');
      }

      var badge = document.getElementById('lcoNotifCount');
      if (badge) {
        var current = parseInt(badge.textContent) || 0;
        var newCount = Math.max(0, current - 1);
        badge.textContent = newCount;
        badge.style.display = newCount > 0 ? '' : 'none';
      }
    } catch (e) {
      console.error('Mark notification read error:', e);
      showToast('Failed to mark notification as read.', 'error');
    }
  }

  async function markAllNotificationsRead() {
    try {
      var { error } = await sb.from('notifications')
        .update({ is_read: true })
        .eq('lco_id', lcoId)
        .eq('recipient_role', 'LCO_ADMIN')
        .is('customer_id', null)
        .is('technician_id', null)
        .eq('is_read', false);

      if (error) throw error;
      showToast('All notifications marked as read', 'success');
      loadNotifications();
    } catch (e) {
      console.error('Mark all read error:', e);
      showToast('Failed to mark all as read', 'error');
    }
  }

  async function loadNotificationPreferences() {
    var form = document.getElementById('lcoPrefForm');
    if (!form) return;
    form.innerHTML = '<div style="grid-column:1/-1; padding:20px; text-align:center; color:var(--slate);">Loading preferences…</div>';

    try {
      var { data, error } = await sb.rpc('get_my_notification_preferences', { p_role: 'LCO_ADMIN' });
      if (error) throw error;

      notifPreferencesCache = data || [];

      var savePrefBtnEl = document.getElementById('lcoSavePrefBtn');
      if (!notifPreferencesCache.length) {
        form.innerHTML = '<div style="grid-column:1/-1; padding:20px; text-align:center; color:var(--slate);">No notification preferences available.</div>';
        if (savePrefBtnEl) savePrefBtnEl.disabled = true;
        return;
      }
      if (savePrefBtnEl) savePrefBtnEl.disabled = false;

      var categoryDescriptions = {
        'CUSTOMER_ACTIVITY': 'Alerts for customer account activations & updates.',
        'SERVICE_REQUEST': 'Notifications when service requests are created or updated.',
        'TECHNICIAN_ACTIVITY': 'Updates when technicians start work or resolve tickets.',
        'PAYMENT': 'Payment receipts & bill settlements.',
        'SYSTEM': 'System maintenance & security events.',
        'ANNOUNCEMENT': 'Platform feature releases & announcements.'
      };

      form.innerHTML = notifPreferencesCache.map(function(pref) {
        var catMeta = getCategoryMeta(pref.category);
        var desc = categoryDescriptions[pref.category] || 'Custom notification delivery preferences.';
        var isMandatory = (pref.category === 'SYSTEM');

        return '<div class="lco-pref-card" data-cat="' + pref.category + '">' +
          '<div class="lco-pref-card-title">' + catMeta.icon + ' ' + esc(catMeta.label) + '</div>' +
          '<div class="lco-pref-card-desc">' + esc(desc) + '</div>' +
          '<div class="lco-pref-channels">' +
            '<div class="lco-pref-channel-row">' +
              '<span>In-App Feed</span>' +
              '<label class="lco-switch">' +
                '<input type="checkbox" class="pref-in-app" ' + (pref.channel_in_app ? 'checked' : '') + (isMandatory ? ' disabled' : '') + '>' +
                '<span class="lco-slider"></span>' +
              '</label>' +
            '</div>' +
            '<div class="lco-pref-channel-row">' +
              '<span>Email Alert</span>' +
              '<label class="lco-switch">' +
                '<input type="checkbox" class="pref-email" ' + (pref.channel_email ? 'checked' : '') + '>' +
                '<span class="lco-slider"></span>' +
              '</label>' +
            '</div>' +
          '</div>' +
        '</div>';
      }).join('');

    } catch (e) {
      console.error('Load notification preferences error:', e);
      form.innerHTML = '<div style="grid-column:1/-1; padding:20px; text-align:center; color:#E74C3C;">Failed to load preferences.</div>';
      var savePrefBtnErr = document.getElementById('lcoSavePrefBtn');
      if (savePrefBtnErr) savePrefBtnErr.disabled = true;
    }
  }

  async function saveNotificationPreferences() {
    var prefFormEl = document.getElementById('lcoPrefForm');
    if (!prefFormEl || prefFormEl.querySelectorAll('.lco-pref-card').length === 0) {
      showToast('No notification preferences loaded — nothing to save.', 'error');
      return;
    }
    var saveBtn = document.getElementById('lcoSavePrefBtn');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
    }

    try {
      var form = document.getElementById('lcoPrefForm');
      var updatedPrefs = [];
      form.querySelectorAll('.lco-pref-card').forEach(function(card) {
        var cat = card.dataset.cat;
        var inApp = card.querySelector('.pref-in-app').checked;
        var email = card.querySelector('.pref-email').checked;
        updatedPrefs.push({ category: cat, channel_in_app: inApp, channel_email: email });
      });

      var { data, error } = await sb.rpc('save_my_notification_preferences', {
        p_role: 'LCO_ADMIN',
        p_preferences: updatedPrefs
      });

      if (error) throw error;
      showToast('Notification preferences saved!', 'success');
      document.getElementById('lcoNotifPrefCard').style.display = 'none';
    } catch (e) {
      console.error('Save preferences error:', e);
      showToast('Failed to save preferences', 'error');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Preferences';
      }
    }
  }


  /* ══════════════════════════════════════════════
     BROADCASTS & URGENT NOTICES (Phase 11 Batch 2)
     ══════════════════════════════════════════════ */

  var activeNotifSubTab = 'feed';

  function setupNotifSubTabs() {
    var subTabBtns = document.querySelectorAll('.lco-sub-tab-btn[data-notif-tab]');
    subTabBtns.forEach(function(btn) {
      btn.addEventListener('click', function() {
        subTabBtns.forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        activeNotifSubTab = btn.dataset.notifTab;

        var feedWrap = document.getElementById('notifTabFeedContainer');
        var broadcastsWrap = document.getElementById('notifTabBroadcastsContainer');
        var urgentWrap = document.getElementById('notifTabUrgentContainer');
        var historyWrap = document.getElementById('notifTabHistoryContainer');

        if (feedWrap) feedWrap.style.display = (activeNotifSubTab === 'feed') ? 'block' : 'none';
        if (broadcastsWrap) broadcastsWrap.style.display = (activeNotifSubTab === 'broadcasts') ? 'block' : 'none';
        if (urgentWrap) urgentWrap.style.display = (activeNotifSubTab === 'urgent') ? 'block' : 'none';
        if (historyWrap) historyWrap.style.display = (activeNotifSubTab === 'history') ? 'block' : 'none';

        if (activeNotifSubTab === 'feed') {
          loadNotifications();
        } else if (activeNotifSubTab === 'broadcasts') {
          loadBroadcastHistory();
        } else if (activeNotifSubTab === 'urgent') {
          loadUrgentNoticesHistory();
        } else if (activeNotifSubTab === 'history') {
          loadCommunicationHistory();
        }
      });
    });

    var catSel = document.getElementById('lcoCommCategorySelect');
    if (catSel) {
      catSel.addEventListener('change', function() {
        if (activeNotifSubTab === 'history') loadCommunicationHistory();
      });
    }

    var searchInput = document.getElementById('lcoCommSearchInput');
    if (searchInput) {
      var debounceTimer;
      searchInput.addEventListener('input', function() {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(function() {
          if (activeNotifSubTab === 'history') loadCommunicationHistory();
        }, 300);
      });
    }
  }

  async function loadCommunicationHistory() {
    var body = document.getElementById('lcoCommHistoryBody');
    if (!body) return;
    body.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:32px; color:var(--slate);">Loading communication history…</td></tr>';

    var category = document.getElementById('lcoCommCategorySelect') ? document.getElementById('lcoCommCategorySelect').value : 'ALL';
    var search = document.getElementById('lcoCommSearchInput') ? document.getElementById('lcoCommSearchInput').value.trim() : '';

    try {
      var { data, error } = await sb.rpc('get_lco_communication_history', {
        p_category: category,
        p_search: search || null
      });
      if (error) throw error;

      var events = data || [];
      if (events.length === 0) {
        body.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:32px; color:var(--slate);">No communication history records found.</td></tr>';
        return;
      }

      body.innerHTML = events.map(function(ev) {
        var catBadge = renderCategoryBadge(ev.category);
        var channelBadge = renderChannelBadge(ev.channel);
        var statusBadge = renderCommStatusBadge(ev.status_label);

        return '<tr>' +
          '<td><strong style="color:var(--ink);">' + esc(ev.title) + '</strong></td>' +
          '<td>' + catBadge + '</td>' +
          '<td><div style="font-size:13px; color:#475569; max-width:320px;">' + esc(ev.summary) + '</div></td>' +
          '<td><strong>' + esc(ev.recipient_name || '—') + '</strong> <span style="font-size:11px; color:#64748B;">(' + esc(ev.recipient_role || '') + ')</span></td>' +
          '<td>' + channelBadge + '</td>' +
          '<td>' + statusBadge + '</td>' +
          '<td>' + formatDateFull(ev.created_at) + '</td>' +
          '</tr>';
      }).join('');
    } catch (e) {
      console.error('Load communication history error:', e);
      body.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:32px; color:#DC2626;">Failed to load communication history.</td></tr>';
    }
  }

  function renderCategoryBadge(cat) {
    var cls = 'default';
    if (cat === 'ACCOUNT') cls = 'account';
    else if (cat === 'SERVICE_REQUEST') cls = 'service';
    else if (cat === 'PAYMENT') cls = 'payment';
    else if (cat === 'ANNOUNCEMENT') cls = 'announcement';
    else if (cat === 'TECHNICIAN_ACTIVITY') cls = 'technician';
    return '<span class="lco-notif-cat-badge ' + cls + '">' + esc(cat) + '</span>';
  }

  function renderChannelBadge(ch) {
    var bg = '#E2E8F0', color = '#334155';
    if (ch === 'In-App Feed') { bg = '#E0F2FE'; color = '#0369A1'; }
    else if (ch === 'Email Invite (Sent/Attempted)') { bg = '#FEF3C7'; color = '#92400E'; }
    else if (ch === 'Urgent Notice Banner') { bg = '#FEE2E2'; color = '#991B1B'; }
    else if (ch === 'Broadcast Feed') { bg = '#F3E8FF'; color = '#6B21A8'; }
    return '<span style="display:inline-block; padding:3px 8px; border-radius:12px; font-size:11px; font-weight:600; background:' + bg + '; color:' + color + ';">' + esc(ch) + '</span>';
  }

  function renderCommStatusBadge(status) {
    var bg = '#F1F5F9', color = '#475569';
    var st = (status || '').toUpperCase();
    if (st === 'READ' || st === 'ACTIVATED' || st === 'ACTIVE') { bg = '#DCFCE7'; color = '#166534'; }
    else if (st === 'UNREAD' || st === 'INVITED' || st === 'PENDING') { bg = '#FEF9C3'; color = '#854D0E'; }
    else if (st === 'FAILED' || st === 'EXPIRED' || st === 'INACTIVE') { bg = '#FEE2E2'; color = '#991B1B'; }
    return '<span style="display:inline-block; padding:2px 8px; border-radius:4px; font-size:11px; font-weight:700; background:' + bg + '; color:' + color + ';">' + esc(status || '—') + '</span>';
  }

  async function loadBroadcastHistory() {
    var body = document.getElementById('lcoBroadcastHistoryBody');
    if (!body) return;
    body.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:32px; color:var(--slate);">Loading broadcast history…</td></tr>';

    try {
      var { data, error } = await sb.rpc('get_lco_broadcast_history');
      if (error) throw error;

      var broadcasts = data || [];
      if (broadcasts.length === 0) {
        body.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:32px; color:var(--slate);">No broadcasts sent yet.</td></tr>';
        return;
      }

      body.innerHTML = broadcasts.map(function(b) {
        var audLabel = b.audience === 'ALL_CUSTOMERS' ? '👥 All Customers' : '🎯 Selected Customers';
        var statusBadge = b.status === 'EXPIRED' 
          ? '<span class="lco-badge" style="background:#64748B; color:white;">EXPIRED</span>'
          : '<span class="lco-badge active">ACTIVE</span>';

        return '<tr>' +
          '<td><strong style="color:#0F172A;">' + esc(b.title) + '</strong><div style="font-size:12px; color:#64748B; margin-top:2px;">' + esc(b.message) + '</div></td>' +
          '<td>' + audLabel + '</td>' +
          '<td><strong>' + (b.recipient_count || 0) + '</strong> customers</td>' +
          '<td>' + (b.expires_at ? formatDateFull(b.expires_at) : '— Never') + '</td>' +
          '<td>' + statusBadge + '</td>' +
          '<td>' + formatDateFull(b.created_at) + '</td>' +
          '</tr>';
      }).join('');
    } catch (e) {
      console.error('Load broadcast history error:', e);
      body.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:32px; color:#DC2626;">Failed to load broadcast history.</td></tr>';
    }
  }

  async function loadUrgentNoticesHistory() {
    var body = document.getElementById('lcoUrgentNoticesBody');
    if (!body) return;
    body.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:32px; color:var(--slate);">Loading urgent notices…</td></tr>';

    try {
      var { data, error } = await sb.rpc('get_lco_urgent_notices_history');
      if (error) throw error;

      var notices = data || [];
      if (notices.length === 0) {
        body.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:32px; color:var(--slate);">No urgent notices published yet.</td></tr>';
        return;
      }

      body.innerHTML = notices.map(function(un) {
        var audLabel = un.audience === 'ALL_CUSTOMERS' ? '👥 All Customers' : '🎯 Selected Customers';
        var statusBadge = '';
        if (un.status === 'INACTIVE') {
          statusBadge = '<span class="lco-badge" style="background:#94A3B8; color:white;">INACTIVE</span>';
        } else if (un.status === 'EXPIRED') {
          statusBadge = '<span class="lco-badge" style="background:#64748B; color:white;">EXPIRED</span>';
        } else {
          statusBadge = '<span class="lco-badge urgent" style="background:#DC2626; color:white;">🚨 ACTIVE</span>';
        }

        // An expired notice must not be re-activatable — once its expiry
        // has passed it stays dead, whatever its stored status says.
        var isExpired = un.status === 'EXPIRED' || (un.expires_at && new Date(un.expires_at).getTime() < Date.now());
        var toggleAction;
        if (un.is_active) {
          toggleAction = '<button class="lco-quick-btn secondary btn-toggle-urgent" data-notice-id="' + un.id + '" data-next-state="false" style="padding:4px 10px; font-size:12px; color:#DC2626; border-color:#FCA5A5;">Deactivate</button>';
        } else if (isExpired) {
          toggleAction = '<span style="font-size:12px; color:#94A3B8; font-weight:600;">Expired</span>';
        } else {
          toggleAction = '<button class="lco-quick-btn secondary btn-toggle-urgent" data-notice-id="' + un.id + '" data-next-state="true" style="padding:4px 10px; font-size:12px; color:#166534; border-color:#86EFAC;">Activate</button>';
        }

        return '<tr>' +
          '<td><strong style="color:#B91C1C;">' + esc(un.title) + '</strong><div style="font-size:12px; color:#64748B; margin-top:2px;">' + esc(un.message) + '</div></td>' +
          '<td>' + audLabel + '</td>' +
          '<td><strong>' + (un.recipient_count || 0) + '</strong> customers</td>' +
          '<td><strong>' + (un.dismissal_count || 0) + '</strong> dismissed</td>' +
          '<td>' + (un.expires_at ? formatDateFull(un.expires_at) : '— Never') + '</td>' +
          '<td>' + statusBadge + '</td>' +
          '<td>' + formatDateFull(un.created_at) + '</td>' +
          '<td>' + toggleAction + '</td>' +
          '</tr>';
      }).join('');

      body.querySelectorAll('.btn-toggle-urgent').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var nId = btn.dataset.noticeId;
          var nextState = (btn.dataset.nextState === 'true');
          toggleUrgentNoticeStatus(nId, nextState);
        });
      });

    } catch (e) {
      console.error('Load urgent notices history error:', e);
      body.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:32px; color:#DC2626;">Failed to load urgent notices.</td></tr>';
    }
  }

  async function toggleUrgentNoticeStatus(noticeId, isActive) {
    try {
      var { error } = await sb.rpc('toggle_urgent_notice_status', {
        p_notice_id: noticeId,
        p_is_active: isActive
      });
      if (error) throw error;
      showToast(isActive ? 'Urgent notice activated!' : 'Urgent notice deactivated', 'success');
      loadUrgentNoticesHistory();
    } catch (e) {
      console.error('Toggle urgent notice status error:', e);
      showToast('Failed to update notice status', 'error');
    }
  }

  function setupBroadcastModals() {
    var broadcastModal = document.getElementById('createBroadcastModal');
    var openBroadcastBtn = document.getElementById('openCreateBroadcastBtn');
    var cancelBroadcastBtn = document.getElementById('cancelBroadcastBtn');
    var broadcastForm = document.getElementById('createBroadcastForm');

    var urgentModal = document.getElementById('createUrgentNoticeModal');
    var openUrgentBtn = document.getElementById('openCreateUrgentNoticeBtn');
    var cancelUrgentBtn = document.getElementById('cancelUrgentNoticeBtn');
    var urgentForm = document.getElementById('createUrgentNoticeForm');

    // Broadcast Audience Radio Toggle
    var bAudRadios = document.querySelectorAll('input[name="broadcastAudience"]');
    var bSelectWrap = document.getElementById('broadcastCustSelectWrap');
    bAudRadios.forEach(function(r) {
      r.addEventListener('change', function() {
        if (r.value === 'SELECTED_CUSTOMERS') {
          if (bSelectWrap) bSelectWrap.style.display = 'block';
          populateCustomerSelectBox('broadcastCustSelectBox');
        } else {
          if (bSelectWrap) bSelectWrap.style.display = 'none';
        }
      });
    });

    if (openBroadcastBtn && broadcastModal) {
      openBroadcastBtn.addEventListener('click', function() {
        broadcastModal.classList.add('visible');
        if (document.querySelector('input[name="broadcastAudience"]:checked').value === 'SELECTED_CUSTOMERS') {
          populateCustomerSelectBox('broadcastCustSelectBox');
        }
      });
    }

    if (cancelBroadcastBtn && broadcastModal) {
      cancelBroadcastBtn.addEventListener('click', function() {
        broadcastModal.classList.remove('visible');
        if (broadcastForm) broadcastForm.reset();
        if (bSelectWrap) bSelectWrap.style.display = 'none';
      });
    }

    if (broadcastForm) {
      broadcastForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        await handleBroadcastSubmit();
      });
    }

    // Urgent Notice Audience Radio Toggle
    var uAudRadios = document.querySelectorAll('input[name="urgentAudience"]');
    var uSelectWrap = document.getElementById('urgentCustSelectWrap');
    uAudRadios.forEach(function(r) {
      r.addEventListener('change', function() {
        if (r.value === 'SELECTED_CUSTOMERS') {
          if (uSelectWrap) uSelectWrap.style.display = 'block';
          populateCustomerSelectBox('urgentCustSelectBox');
        } else {
          if (uSelectWrap) uSelectWrap.style.display = 'none';
        }
      });
    });

    if (openUrgentBtn && urgentModal) {
      openUrgentBtn.addEventListener('click', function() {
        urgentModal.classList.add('visible');
        if (document.querySelector('input[name="urgentAudience"]:checked').value === 'SELECTED_CUSTOMERS') {
          populateCustomerSelectBox('urgentCustSelectBox');
        }
      });
    }

    if (cancelUrgentBtn && urgentModal) {
      cancelUrgentBtn.addEventListener('click', function() {
        urgentModal.classList.remove('visible');
        if (urgentForm) urgentForm.reset();
        if (uSelectWrap) uSelectWrap.style.display = 'none';
      });
    }

    if (urgentForm) {
      urgentForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        await handleUrgentNoticeSubmit();
      });
    }
  }

  async function populateCustomerSelectBox(boxId) {
    var box = document.getElementById(boxId);
    if (!box) return;
    box.innerHTML = '<div style="font-size:13px; color:#64748B;">Loading active customers...</div>';

    try {
      var { data, error } = await sb.from('customers')
        .select('id, full_name, customer_id, phone')
        .eq('lco_id', lcoId)
        .eq('service_status', 'ACTIVE')
        .order('full_name', { ascending: true });

      if (error) throw error;
      var customers = data || [];
      if (customers.length === 0) {
        box.innerHTML = '<div style="font-size:13px; color:#DC2626;">No active customers found.</div>';
        return;
      }

      box.innerHTML = customers.map(function(c) {
        return '<label style="display:flex; align-items:center; gap:8px; padding:4px 0; font-size:13px; cursor:pointer; border-bottom:1px solid #F1F5F9;">' +
          '<input type="checkbox" class="cust-select-chk" value="' + c.id + '">' +
          '<span><strong>' + esc(c.full_name) + '</strong> (' + esc(c.customer_id) + ') — ' + esc(c.phone || '') + '</span>' +
          '</label>';
      }).join('');
    } catch (e) {
      console.error('Populate customer select box error:', e);
      box.innerHTML = '<div style="font-size:13px; color:#DC2626;">Failed to load active customers.</div>';
    }
  }

  async function handleBroadcastSubmit() {
    var title = document.getElementById('broadcastTitle').value.trim();
    var message = document.getElementById('broadcastMessage').value.trim();
    var audience = document.querySelector('input[name="broadcastAudience"]:checked').value;
    var expiresAtInput = document.getElementById('broadcastExpiresAt').value;
    var expiresAt = expiresAtInput ? new Date(expiresAtInput).toISOString() : null;

    var selectedCustIds = [];
    if (audience === 'SELECTED_CUSTOMERS') {
      var chks = document.querySelectorAll('#broadcastCustSelectBox .cust-select-chk:checked');
      chks.forEach(function(c) { selectedCustIds.push(c.value); });
      if (selectedCustIds.length === 0) {
        showToast('Please select at least one customer.', 'error');
        return;
      }
    }

    var submitBtn = document.getElementById('confirmBroadcastBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending...';

    try {
      var { data, error } = await sb.rpc('create_customer_broadcast', {
        p_title: title,
        p_message: message,
        p_audience: audience,
        p_customer_ids: selectedCustIds.length > 0 ? selectedCustIds : null,
        p_expires_at: expiresAt
      });

      if (error) throw error;

      showToast('Broadcast sent successfully to ' + (data ? data.recipient_count : 0) + ' customer(s)!', 'success');
      document.getElementById('createBroadcastModal').classList.remove('visible');
      document.getElementById('createBroadcastForm').reset();
      document.getElementById('broadcastCustSelectWrap').style.display = 'none';

      // Switch to Broadcast History tab and reload
      activeNotifSubTab = 'broadcasts';
      document.querySelectorAll('.lco-sub-tab-btn').forEach(function(b) {
        b.classList.toggle('active', b.dataset.notifTab === 'broadcasts');
      });
      document.getElementById('notifTabFeedContainer').style.display = 'none';
      document.getElementById('notifTabBroadcastsContainer').style.display = 'block';
      document.getElementById('notifTabUrgentContainer').style.display = 'none';
      var histWrapB = document.getElementById('notifTabHistoryContainer');
      if (histWrapB) histWrapB.style.display = 'none';
      loadBroadcastHistory();

    } catch (e) {
      console.error('Create broadcast error:', e);
      showToast('Failed to create broadcast: ' + (e.message || ''), 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send Broadcast';
    }
  }

  async function handleUrgentNoticeSubmit() {
    var title = document.getElementById('urgentNoticeTitle').value.trim();
    var message = document.getElementById('urgentNoticeMessage').value.trim();
    var audience = document.querySelector('input[name="urgentAudience"]:checked').value;
    var expiresAtInput = document.getElementById('urgentNoticeExpiresAt').value;
    var expiresAt = expiresAtInput ? new Date(expiresAtInput).toISOString() : null;

    var selectedCustIds = [];
    if (audience === 'SELECTED_CUSTOMERS') {
      var chks = document.querySelectorAll('#urgentCustSelectBox .cust-select-chk:checked');
      chks.forEach(function(c) { selectedCustIds.push(c.value); });
      if (selectedCustIds.length === 0) {
        showToast('Please select at least one customer.', 'error');
        return;
      }
    }

    var submitBtn = document.getElementById('confirmUrgentNoticeBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Publishing...';

    try {
      var { data, error } = await sb.rpc('create_urgent_notice', {
        p_title: title,
        p_message: message,
        p_audience: audience,
        p_customer_ids: selectedCustIds.length > 0 ? selectedCustIds : null,
        p_expires_at: expiresAt
      });

      if (error) throw error;

      showToast('Urgent notice published to ' + (data ? data.recipient_count : 0) + ' customer(s)!', 'success');
      document.getElementById('createUrgentNoticeModal').classList.remove('visible');
      document.getElementById('createUrgentNoticeForm').reset();
      document.getElementById('urgentCustSelectWrap').style.display = 'none';

      // Switch to Urgent Notices tab and reload
      activeNotifSubTab = 'urgent';
      document.querySelectorAll('.lco-sub-tab-btn').forEach(function(b) {
        b.classList.toggle('active', b.dataset.notifTab === 'urgent');
      });
      document.getElementById('notifTabFeedContainer').style.display = 'none';
      document.getElementById('notifTabBroadcastsContainer').style.display = 'none';
      document.getElementById('notifTabUrgentContainer').style.display = 'block';
      var histWrapU = document.getElementById('notifTabHistoryContainer');
      if (histWrapU) histWrapU.style.display = 'none';
      loadUrgentNoticesHistory();

    } catch (e) {
      console.error('Create urgent notice error:', e);
      showToast('Failed to create urgent notice: ' + (e.message || ''), 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Publish Urgent Notice';
    }
  }


  /* ══════════════════════════════════════════════
     PROFILE
     ══════════════════════════════════════════════ */

  function renderProfile() {
    if (!lcoData) return;

    // Avatar initials
    var initials = (lcoData.business_name || '').split(' ').map(function (w) { return w.charAt(0); }).join('').substring(0, 2).toUpperCase();
    document.getElementById('lcoProfileAvatar').textContent = initials;
    document.getElementById('lcoProfileBizName').textContent = lcoData.business_name;
    document.getElementById('lcoProfileStatus').innerHTML = renderStatusBadge(lcoData.status || 'ACTIVE');

    // Business info grid
    var bizGrid = document.getElementById('lcoProfileBizGrid');
    bizGrid.innerHTML =
      detailField('Business / LCO Name', lcoData.business_name) +
      detailField('Owner Name', lcoData.owner_name) +
      detailField('Registered Email', lcoData.email) +
      detailField('Phone', lcoData.phone) +
      detailField('Address', lcoData.address, true) +
      detailField('City', lcoData.city) +
      detailField('State', lcoData.state) +
      detailField('PIN Code', lcoData.pincode);

    // Services
    var svcDiv = document.getElementById('lcoProfileServices');
    var tags = '<div class="lco-service-tags">';
    (lcoData.services || []).forEach(function (s) {
      var cls = '';
      if (s === 'Broadband' || s === 'Wi-Fi') cls = ' broadband';
      else if (s === 'Both') cls = ' both';
      tags += '<span class="lco-service-tag' + cls + '">' + esc(s) + '</span>';
    });
    tags += '</div>';
    if (lcoData.other_service_description) {
      tags += '<div style="margin-top:8px;font-size:13px;color:var(--slate);">Other: ' + esc(lcoData.other_service_description) + '</div>';
    }
    svcDiv.innerHTML = tags;

    // Service area
    var areaGrid = document.getElementById('lcoProfileAreaGrid');
    areaGrid.innerHTML =
      detailField('Locality', lcoData.service_area_locality, true) +
      detailField('City', lcoData.service_area_city) +
      detailField('State', lcoData.service_area_state) +
      detailField('PIN Code', lcoData.service_area_pincode);
    if (lcoData.service_area_description) {
      areaGrid.innerHTML += detailField('Description', lcoData.service_area_description, true);
    }

    // Account info
    var accountGrid = document.getElementById('lcoProfileAccountGrid');
    accountGrid.innerHTML =
      detailField('Application ID', lcoData.application_id) +
      detailField('Account Status', lcoData.status || '—') +
      detailField('Registered', formatDateFull(lcoData.created_at)) +
      detailField('Last Updated', formatDateFull(lcoData.updated_at));
  }


  /* ══════════════════════════════════════════════
     ADD CUSTOMER MODAL
     ══════════════════════════════════════════════ */

  function setupAddCustomerModal() {
    var modal = document.getElementById('addCustomerModal');
    var openBtns = document.querySelectorAll('[data-action="add-customer"]');
    var cancelBtn = document.getElementById('addCustCancelBtn');
    var form = document.getElementById('addCustomerForm');

    if (!modal || !form) return;

    openBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        modal.classList.add('visible');
      });
    });

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        modal.classList.remove('visible');
        form.reset();
        clearFormErrors();
      });
    }

    modal.addEventListener('click', function (e) {
      if (e.target === modal) {
        modal.classList.remove('visible');
        form.reset();
        clearFormErrors();
      }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      addCustomer();
    });

    // Close on Escape
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        modal.classList.remove('visible');
        if (form) form.reset();
        clearFormErrors();
      }
    });
  }

  function clearFormErrors() {
    document.querySelectorAll('.lco-form-error').forEach(function (el) {
      el.classList.remove('visible');
    });
  }

  async function addCustomer() {
    var fullName = document.getElementById('custFullName').value.trim();
    var phone = document.getElementById('custPhone').value.trim();
    var email = document.getElementById('custEmail').value.trim();
    var address = document.getElementById('custAddress').value.trim();
    var city = document.getElementById('custCity').value.trim();
    var state = document.getElementById('custState').value.trim();
    var pincode = document.getElementById('custPincode').value.trim();
    var serviceType = document.getElementById('custServiceType').value;
    var planName = document.getElementById('custPlanName').value.trim();
    var notes = document.getElementById('custNotes').value.trim();

    // Validation
    clearFormErrors();
    var hasErrors = false;
    if (!fullName) { showFieldError('custFullName-error'); hasErrors = true; }
    if (!phone) { showFieldError('custPhone-error'); hasErrors = true; }
    else if (!/^[6-9]\d{9}$/.test(phone)) {
      var phoneErr = document.getElementById('custPhone-error');
      if (phoneErr) phoneErr.textContent = 'Enter a valid 10-digit Indian mobile number';
      showFieldError('custPhone-error'); hasErrors = true;
    }
    if (pincode && !/^[1-9]\d{5}$/.test(pincode)) { showFieldError('custPincode-error'); hasErrors = true; }
    if (!serviceType) { showFieldError('custServiceType-error'); hasErrors = true; }

    if (hasErrors) return;

    var btn = document.getElementById('addCustConfirmBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="lco-spinner"></span> Adding…';

    try {
      // Insert customer — customer_id is assigned atomically by DB BEFORE INSERT trigger
      var { data: newCust, error: insertError } = await sb.from('customers')
        .insert({
          lco_id: lcoId,
          full_name: fullName,
          phone: phone,
          email: email || null,
          address: address || null,
          city: city || null,
          state: state || null,
          pincode: pincode || null,
          service_type: serviceType,
          plan_name: planName || null,
          service_status: 'ACTIVE',
          connection_date: localDateStr(),
          notes: notes || null
        })
        .select()
        .single();

      if (insertError) throw insertError;

      var customerId = newCust.customer_id;

      // Automatically trigger activation email if email address was provided
      if (email) {
        try {
          var targetId = (newCust && newCust.id) ? newCust.id : customerId;
          var { data: invData, error: invErr } = await sb.functions.invoke('send-customer-invitation', {
            body: { customer_id: targetId }
          });
          if (!invErr && invData && invData.ok) {
            showToast('Customer added & activation email sent! ID: ' + customerId, 'success');
          } else {
            console.warn('Auto invitation send failed:', invErr || (invData ? invData.error : 'Unknown error'));
            showToast('Customer added (ID: ' + customerId + ')! Note: Email delivery failed.', 'warning');
          }
        } catch (invErr) {
          console.warn('Auto invitation send error:', invErr);
          showToast('Customer added (ID: ' + customerId + ')! Email invitation could not be sent.', 'warning');
        }
      } else {
        showToast('Customer added successfully! ID: ' + customerId, 'success');
      }

      // Close modal and reset form
      document.getElementById('addCustomerModal').classList.remove('visible');
      document.getElementById('addCustomerForm').reset();
      clearFormErrors();

      // Refresh data
      await loadCustomers();
      await loadStats();

    } catch (e) {
      console.error('Add customer error:', e);
      showToast('Failed to add customer. ' + (e.message || ''), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '+ Add Customer';
    }
  }

  function showFieldError(errorId) {
    var el = document.getElementById(errorId);
    if (el) el.classList.add('visible');
  }


  /* ══════════════════════════════════════════════
     PHASE 7: EDIT CUSTOMER MODAL
     ══════════════════════════════════════════════ */

  function setupEditCustomerModal() {
    var modal = document.getElementById('editCustomerModal');
    var cancelBtn = document.getElementById('editCustCancelBtn');
    var form = document.getElementById('editCustomerForm');

    if (!modal || !form) return;

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        modal.classList.remove('visible');
        form.reset();
      });
    }

    modal.addEventListener('click', function (e) {
      if (e.target === modal) {
        modal.classList.remove('visible');
        form.reset();
      }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      saveEditedCustomer();
    });
  }

  function openEditCustomerModal(cust) {
    var modal = document.getElementById('editCustomerModal');
    if (!modal || !cust) return;

    document.getElementById('editCustDbId').value = cust.id;
    document.getElementById('editCustFullName').value = cust.full_name || '';
    document.getElementById('editCustPhone').value = cust.phone || '';
    document.getElementById('editCustEmail').value = cust.email || '';
    document.getElementById('editCustAddress').value = cust.address || '';
    document.getElementById('editCustCity').value = cust.city || '';
    document.getElementById('editCustState').value = cust.state || '';
    document.getElementById('editCustPincode').value = cust.pincode || '';
    document.getElementById('editCustServiceType').value = cust.service_type || 'Broadband';
    document.getElementById('editCustNotes').value = cust.notes || '';

    modal.classList.add('visible');
  }

  async function saveEditedCustomer() {
    var dbId = document.getElementById('editCustDbId').value;
    var fullName = document.getElementById('editCustFullName').value.trim();
    var phone = document.getElementById('editCustPhone').value.trim();
    var email = document.getElementById('editCustEmail').value.trim();
    var address = document.getElementById('editCustAddress').value.trim();
    var city = document.getElementById('editCustCity').value.trim();
    var state = document.getElementById('editCustState').value.trim();
    var pincode = document.getElementById('editCustPincode').value.trim();
    var serviceType = document.getElementById('editCustServiceType').value;
    var notes = document.getElementById('editCustNotes').value.trim();

    document.querySelectorAll('#editCustomerForm .lco-form-error').forEach(function (el) { el.classList.remove('visible'); });
    if (!fullName) {
      document.getElementById('editCustFullName-error').classList.add('visible');
      return;
    }
    if (!phone || !/^[6-9]\d{9}$/.test(phone)) {
      var editPhoneErr = document.getElementById('editCustPhone-error');
      if (editPhoneErr) {
        editPhoneErr.textContent = phone ? 'Enter a valid 10-digit Indian mobile number' : 'Phone number is required';
        editPhoneErr.classList.add('visible');
      }
      return;
    }
    if (pincode && !/^[1-9]\d{5}$/.test(pincode)) {
      var editPinErr = document.getElementById('editCustPincode-error');
      if (editPinErr) editPinErr.classList.add('visible');
      return;
    }

    var btn = document.getElementById('editCustConfirmBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="lco-spinner"></span> Saving…';

    try {
      var { error } = await sb.from('customers')
        .update({
          full_name: fullName,
          phone: phone,
          email: email || null,
          address: address || null,
          city: city || null,
          state: state || null,
          pincode: pincode || null,
          service_type: serviceType,
          notes: notes || null
        })
        .eq('id', dbId)
        .eq('lco_id', lcoId);

      if (error) throw error;

      showToast('Customer updated successfully!', 'success');

      document.getElementById('editCustomerModal').classList.remove('visible');
      document.getElementById('editCustomerForm').reset();

      // Refresh data and re-open detail view
      await loadCustomers();
      var updated = allCustomers.find(function (c) { return c.id === dbId; });
      if (updated) openCustomerDetail(updated.id);

    } catch (e) {
      console.error('Save edit customer error:', e);
      showToast('Failed to save changes. ' + (e.message || ''), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save Changes';
    }
  }


  /* ══════════════════════════════════════════════
     PHASE 7: CHANGE SERVICE STATUS MODAL
     ══════════════════════════════════════════════ */

  function setupChangeStatusModal() {
    var modal = document.getElementById('changeStatusModal');
    var cancelBtn = document.getElementById('changeStatusCancelBtn');
    var form = document.getElementById('changeStatusForm');

    if (!modal || !form) return;

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        modal.classList.remove('visible');
      });
    }

    modal.addEventListener('click', function (e) {
      if (e.target === modal) {
        modal.classList.remove('visible');
      }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      changeCustomerStatus();
    });
  }

  function openChangeStatusModal(cust) {
    var modal = document.getElementById('changeStatusModal');
    if (!modal || !cust) return;

    document.getElementById('changeStatusCustId').value = cust.id;
    document.getElementById('changeStatusCustName').value = cust.full_name + ' (' + cust.customer_id + ')';
    document.getElementById('changeStatusCurrentBadge').innerHTML = renderStatusBadge(cust.service_status);
    document.getElementById('changeStatusSelect').value = cust.service_status || 'ACTIVE';

    modal.classList.add('visible');
  }

  async function changeCustomerStatus() {
    var custId = document.getElementById('changeStatusCustId').value;
    var newStatus = document.getElementById('changeStatusSelect').value;

    if (!custId || !newStatus) return;

    // Guard: only allow DB-supported statuses
    var allowedStatuses = ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'DISCONNECTED'];
    if (allowedStatuses.indexOf(newStatus) === -1) {
      showToast('Invalid status value.', 'error');
      return;
    }

    var btn = document.getElementById('changeStatusConfirmBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="lco-spinner"></span> Updating…';

    try {
      var { error } = await sb.from('customers')
        .update({ service_status: newStatus })
        .eq('id', custId)
        .eq('lco_id', lcoId);

      if (error) throw error;

      showToast('Service status changed to ' + newStatus, 'success');

      document.getElementById('changeStatusModal').classList.remove('visible');

      // Refresh data and re-open detail view
      await loadCustomers();
      await loadStats();
      var updated = allCustomers.find(function (c) { return c.id === custId; });
      if (updated) openCustomerDetail(updated.id);

    } catch (e) {
      console.error('Change status error:', e);
      showToast('Failed to update status. ' + (e.message || ''), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Update Status';
    }
  }


  /* ══════════════════════════════════════════════
     TOAST
     ══════════════════════════════════════════════ */

  function showToast(message, type) {
    var container = document.getElementById('lcoToastContainer');
    if (!container) return;

    var toast = document.createElement('div');
    toast.className = 'lco-toast ' + (type || '');
    var icon = type === 'error' ? '⚠️' : type === 'success' ? '✓' : '💬';
    toast.innerHTML = '<span class="lco-toast-icon">' + icon + '</span>' + esc(message);
    container.appendChild(toast);
    setTimeout(function () {
      toast.classList.add('removing');
      setTimeout(function () { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 300);
    }, 4000);
  }


  /* ══════════════════════════════════════════════
     PHASE 8: BILLING & PAYMENTS LOGIC
     ══════════════════════════════════════════════ */

  async function loadBillingData() {
    if (!lcoId) return;

    try {
      // 1. Fetch all bills for this LCO
      var { data: bills, error: billsErr } = await sb.from('customer_bills')
        .select('*, customers(full_name, customer_id)')
        .eq('lco_id', lcoId)
        .order('created_at', { ascending: false });

      if (billsErr) throw billsErr;
      allBills = bills || [];

      // Derive OVERDUE at load (audit LA-1): nothing in the backend ever
      // sets a bill's stored status to OVERDUE, so a PENDING bill whose
      // due date has passed with a balance remaining is overdue. This is
      // display-only — the in-memory copy is adjusted so the stats, the
      // Overdue filter and the status badges all see it; the stored
      // status is never written back (Record Payment recomputes the
      // stored status from the amounts when a payment is recorded).
      var nowD = new Date();
      var todayStr = nowD.getFullYear() + '-' +
        String(nowD.getMonth() + 1).padStart(2, '0') + '-' +
        String(nowD.getDate()).padStart(2, '0');
      allBills.forEach(function (b) {
        if (b.status !== 'PENDING' || !b.due_date) return;
        var balance = Number(b.amount || 0) - Number(b.paid_amount || 0);
        if (balance > 0 && String(b.due_date).slice(0, 10) < todayStr) {
          b.status = 'OVERDUE';
        }
      });

      // 2. Fetch all payments for this LCO
      var { data: payments, error: payErr } = await sb.from('customer_payments')
        .select('*, customers(full_name, customer_id), customer_bills(bill_number)')
        .eq('lco_id', lcoId)
        .order('payment_date', { ascending: false });

      if (payErr) throw payErr;
      allPayments = payments || [];
      renderCollectionSummary();

      // 3. Render stats & tables
      renderBillingStats();
      renderBillsTable();
      renderPaymentsTable();

    } catch (err) {
      console.error('Load LCO billing data error:', err);
      showToast('Failed to load billing information.', 'error');
      var billsBody = document.getElementById('lcoBillsTableBody');
      if (billsBody) billsBody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:32px; color:#DC2626;">Failed to load bills. <button class="lco-quick-btn secondary lco-billing-retry" style="margin-left:8px; padding:4px 12px; font-size:12px;">Retry</button></td></tr>';
      var payBody = document.getElementById('lcoPaymentsTableBody');
      if (payBody) payBody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:32px; color:#DC2626;">Failed to load payments. <button class="lco-quick-btn secondary lco-billing-retry" style="margin-left:8px; padding:4px 12px; font-size:12px;">Retry</button></td></tr>';
      document.querySelectorAll('.lco-billing-retry').forEach(function (b) {
        b.addEventListener('click', function () { loadBillingData(); });
      });
    }
  }

  function renderBillingStats() {
    var totalBilled = 0;
    var totalCollected = 0;
    var totalOutstanding = 0;
    var overdueCount = 0;

    allBills.forEach(function (b) {
      totalBilled += Number(b.amount || 0);
      var due = Number(b.amount || 0) - Number(b.paid_amount || 0);
      if (b.status === 'PENDING' || b.status === 'OVERDUE') {
        totalOutstanding += (due > 0 ? due : 0);
      }
      if (b.status === 'OVERDUE') {
        overdueCount++;
      }
    });

    allPayments.forEach(function (p) {
      totalCollected += Number(p.amount || 0);
    });

    var billedEl = document.getElementById('lcoBillingStatBilled');
    if (billedEl) billedEl.textContent = '₹' + totalBilled.toFixed(2);

    var collEl = document.getElementById('lcoBillingStatCollected');
    if (collEl) collEl.textContent = '₹' + totalCollected.toFixed(2);

    var outEl = document.getElementById('lcoBillingStatOutstanding');
    if (outEl) outEl.textContent = '₹' + totalOutstanding.toFixed(2);

    var odEl = document.getElementById('lcoBillingStatOverdue');
    if (odEl) odEl.textContent = overdueCount;
  }

  function renderBillsTable() {
    var tbody = document.getElementById('lcoBillsTableBody');
    if (!tbody) return;

    var filtered = getFilteredBills();

    if (filtered.length === 0) {
      var msg = currentBillSearch ? 'No bills match your search.' : 'No customer bills found.';
      tbody.innerHTML = '<tr><td colspan="8"><div class="lco-empty"><div class="lco-empty-icon">💳</div><h3>' + msg + '</h3></div></td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (b) {
      var custName = b.customers ? b.customers.full_name : '—';
      var custId = b.customers ? b.customers.customer_id : '';
      var isUnpaid = b.status === 'PENDING' || b.status === 'OVERDUE';

      return '<tr>' +
        '<td><strong>' + esc(b.bill_number) + '</strong></td>' +
        '<td>' + esc(custName) + (custId ? ' <span style="font-size:11px; color:var(--slate);">(' + esc(custId) + ')</span>' : '') + '</td>' +
        '<td>' + esc(b.plan_name) + '</td>' +
        '<td>₹' + Number(b.amount).toFixed(2) + '</td>' +
        '<td>₹' + Number(b.paid_amount).toFixed(2) + '</td>' +
        '<td>' + formatDate(b.due_date) + '</td>' +
        '<td>' + renderStatusBadge(b.status) + '</td>' +
        '<td>' +
        (isUnpaid ? '<button class="lco-view-btn record-pay-btn" data-bill-id="' + b.id + '" style="font-size:11px; padding:4px 8px;">💳 Record Payment</button>' : '—') +
        '</td>' +
        '</tr>';
    }).join('');

    tbody.querySelectorAll('.record-pay-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openRecordPaymentModalForBill(btn.dataset.billId);
      });
    });
  }

  function getFilteredBills() {
    return allBills.filter(function (b) {
      if (currentBillFilter !== 'all' && b.status !== currentBillFilter) return false;

      if (currentBillSearch) {
        var custName = b.customers ? b.customers.full_name : '';
        var custId = b.customers ? b.customers.customer_id : '';
        var haystack = [b.bill_number, custName, custId, b.plan_name, b.status].join(' ').toLowerCase();
        return haystack.indexOf(currentBillSearch) !== -1;
      }
      return true;
    });
  }

  function renderPaymentsTable() {
    var tbody = document.getElementById('lcoPaymentsTableBody');
    if (!tbody) return;

    if (allPayments.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7"><div class="lco-empty"><div class="lco-empty-icon">🧾</div><h3>No payment transactions recorded</h3></div></td></tr>';
      return;
    }

    var filteredPayments = allPayments;
    if (currentBillSearch) {
      filteredPayments = allPayments.filter(function (p) {
        var custName = p.customers ? p.customers.full_name : '';
        var custId = p.customers ? p.customers.customer_id : '';
        var billNum = p.customer_bills ? p.customer_bills.bill_number : '';
        var haystack = [p.payment_number, custName, custId, billNum, p.payment_method, p.transaction_reference, p.amount].filter(Boolean).join(' ').toLowerCase();
        return haystack.indexOf(currentBillSearch) !== -1;
      });
    }

    if (filteredPayments.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7"><div class="lco-empty"><div class="lco-empty-icon">🔍</div><h3>No payments match your search.</h3></div></td></tr>';
      return;
    }

    tbody.innerHTML = filteredPayments.map(function (p) {
      var custName = p.customers ? p.customers.full_name : '—';
      var billNum = p.customer_bills ? p.customer_bills.bill_number : '—';

      return '<tr>' +
        '<td><strong>' + esc(p.payment_number) + '</strong></td>' +
        '<td>' + esc(custName) + '</td>' +
        '<td>' + esc(billNum) + '</td>' +
        '<td>₹' + Number(p.amount).toFixed(2) + '</td>' +
        '<td><span class="lco-badge">' + esc(p.payment_method) + '</span></td>' +
        '<td>' + formatDateFull(p.payment_date) + '</td>' +
        '<td>' + esc(p.transaction_reference || '—') + '</td>' +
        '</tr>';
    }).join('');
  }

  function setupBillingListeners() {
    var searchInput = document.getElementById('lcoBillingSearchInput');
    if (searchInput) {
      var timer;
      searchInput.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          currentBillSearch = searchInput.value.trim().toLowerCase();
          renderBillsTable();
          renderPaymentsTable();
        }, 250);
      });
    }

    var filterGroup = document.getElementById('lcoBillingFilterGroup');
    if (filterGroup) {
      filterGroup.querySelectorAll('.lco-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          currentBillFilter = btn.dataset.billFilter;
          filterGroup.querySelectorAll('.lco-filter-btn').forEach(function (b) { b.classList.remove('active'); });
          btn.classList.add('active');
          renderBillsTable();
          renderPaymentsTable();
        });
      });
    }

    var openGenBtn = document.getElementById('openGenerateBillBtn');
    if (openGenBtn) {
      openGenBtn.addEventListener('click', openGenerateBillModal);
    }

    var openRecBtn = document.getElementById('openRecordPaymentBtn');
    if (openRecBtn) {
      openRecBtn.addEventListener('click', function () { openRecordPaymentModalForBill(null); });
    }
  }

  function renderCollectionSummary() {
    const actions = document.querySelector('.lco-quick-actions');
    if (!actions) return;
    let el = document.getElementById('collectionOverview');
    if (!el) {
      el = document.createElement('div');
      el.id = 'collectionOverview';
      actions.before(el);
      el.addEventListener('click', function (event) {
        const button = event.target.closest('button[data-bills]');
        if (!button) return;
        switchView('billing');
        const label = button.dataset.bills;
        const filter = document.querySelector('[data-bill-filter="' + (label === 'all' ? 'all' : 'OVERDUE') + '"]');
        if (filter) filter.click();
      });
    }
    const bills = allBills.filter(b => b.status !== 'CANCELLED');
    const paisa = n => Math.round(Number(n || 0) * 100);
    const total = bills.reduce((sum,b) => sum + paisa(b.amount), 0);
    const paid = bills.reduce((sum,b) => sum + paisa(b.paid_amount), 0);
    const late = bills.filter(b => b.status === 'OVERDUE');
    const amount = late.reduce((sum,b) => sum + paisa(b.amount) - paisa(b.paid_amount), 0);
    const cash = v => (v/100).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
    const share = total ? Math.min(100, Math.round(paid/total*100)) : 0;
    el.innerHTML = '<button data-bills="all"><span>Collections · All bills</span><strong>'+cash(paid)+'</strong><small>'+share+'% of '+cash(total)+' billed</small><progress value="'+share+'" max="100"></progress></button>'+
      '<button data-bills="all"><span>Outstanding</span><strong>'+cash(total-paid)+'</strong><small>Review balances →</small></button>'+
      '<button data-bills="overdue"><span>Overdue</span><strong>'+cash(amount)+'</strong><small>'+late.length+' late '+(late.length===1?'bill':'bills')+' →</small></button>';
  }

  function setupGenerateBillModal() {
    var modal = document.getElementById('generateBillModal');
    var form = document.getElementById('generateBillForm');
    var cancelBtn = document.getElementById('genBillCancelBtn');
    var custSelect = document.getElementById('genBillCustomerSelect');

    if (!modal || !form) return;

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () { modal.classList.remove('visible'); });
    }

    if (custSelect) {
      custSelect.addEventListener('change', function () {
        var cust = allCustomers.find(function (c) { return c.id === custSelect.value; });
        if (cust) {
          if (cust.plan_name) document.getElementById('genBillPlanName').value = cust.plan_name;
        }
      });
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();

      var custId = custSelect.value;
      var planName = document.getElementById('genBillPlanName').value.trim();
      var amount = parseFloat(document.getElementById('genBillAmount').value);
      var pStart = document.getElementById('genBillPeriodStart').value;
      var pEnd = document.getElementById('genBillPeriodEnd').value;
      var dueDate = document.getElementById('genBillDueDate').value;
      var notes = document.getElementById('genBillNotes').value.trim();

      var genCustErr = document.getElementById('genBillCustomerSelect-error');
      if (genCustErr) genCustErr.classList.toggle('visible', !custId);
      if (!custId || !planName || isNaN(amount) || amount <= 0 || !pStart || !pEnd || !dueDate) {
        showToast('Please fill in all required bill fields with valid values.', 'error');
        return;
      }

      var confirmBtn = document.getElementById('genBillConfirmBtn');
      if (confirmBtn.disabled) return;
      if (pStart > pEnd || dueDate < pStart || !Number.isFinite(amount) || Math.abs(amount*100-Math.round(amount*100))>1e-6) {
        showToast('Check invoice dates and enter an amount with up to two decimal places.', 'error');
        return;
      }
      if (allBills.some(b => b.customer_id === custId && b.status !== 'CANCELLED' &&
          String(b.plan_name).trim().toLowerCase() === planName.toLowerCase() &&
          b.billing_period_start <= pEnd && pStart <= b.billing_period_end)) {
        showToast('An existing bill for this plan covers part of this period.', 'error');
        return;
      }
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = '<span class="lco-spinner"></span> Generating…';

      try {
        var { data: newBill, error } = await sb.from('customer_bills')
          .insert({
            lco_id: lcoId,
            customer_id: custId,
            plan_name: planName,
            amount: amount,
            paid_amount: 0,
            billing_period_start: pStart,
            billing_period_end: pEnd,
            due_date: dueDate,
            status: 'PENDING',
            notes: notes || null
          })
          .select()
          .single();

        if (error) throw error;

        showToast('Bill ' + newBill.bill_number + ' generated successfully!', 'success');
        modal.classList.remove('visible');
        form.reset();
        await loadBillingData();

      } catch (err) {
        console.error('Generate bill error:', err);
        showToast('Failed to generate bill. ' + (err.message || ''), 'error');
      } finally {
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Generate Bill';
      }
    });
  }

  function openGenerateBillModal() {
    var modal = document.getElementById('generateBillModal');
    var custSelect = document.getElementById('genBillCustomerSelect');
    if (!modal || !custSelect) return;

    if (allCustomers.length === 0) {
      showToast('No customers available to bill.', 'warning');
      return;
    }

    custSelect.innerHTML = '<option value="">Select a customer…</option>' +
      allCustomers.map(function (c) {
        return '<option value="' + c.id + '">' + esc(c.full_name) + ' (' + esc(c.customer_id) + ')</option>';
      }).join('');

    // Pre-set dates
    var today = new Date();
    var firstDay = localDateStr(new Date(today.getFullYear(), today.getMonth(), 1));
    var lastDay = localDateStr(new Date(today.getFullYear(), today.getMonth() + 1, 0));
    var due = today.getDate() > 15
      ? localDateStr(new Date(today.getFullYear(), today.getMonth() + 1, 15))
      : localDateStr(new Date(today.getFullYear(), today.getMonth(), 15));

    document.getElementById('genBillPeriodStart').value = firstDay;
    document.getElementById('genBillPeriodEnd').value = lastDay;
    document.getElementById('genBillDueDate').value = due;

    modal.classList.add('visible');
  }

  function setupRecordPaymentModal() {
    var modal = document.getElementById('recordPaymentModal');
    var form = document.getElementById('recordPaymentForm');
    var cancelBtn = document.getElementById('recPayCancelBtn');
    var billSelect = document.getElementById('recPayBillSelect');

    if (!modal || !form) return;

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () { modal.classList.remove('visible'); });
    }

    if (billSelect) {
      billSelect.addEventListener('change', function () {
        var bill = allBills.find(function (b) { return b.id === billSelect.value; });
        if (bill) {
          var due = Number(bill.amount) - Number(bill.paid_amount);
          document.getElementById('recPayAmount').value = due > 0 ? due.toFixed(2) : bill.amount;
        }
      });
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();

      var billId = billSelect.value;
      var amount = parseFloat(document.getElementById('recPayAmount').value);
      var method = document.getElementById('recPayMethod').value;
      var ref = document.getElementById('recPayReference').value.trim();
      var notes = document.getElementById('recPayNotes').value.trim();

      var bill = allBills.find(function (b) { return b.id === billId; });
      if (!bill) {
        var recBillErrEarly = document.getElementById('recPayBillSelect-error');
        if (recBillErrEarly) recBillErrEarly.classList.add('visible');
        showToast('Please select a valid bill.', 'error');
        return;
      }

      // Verify ownership (tenant guard)
      if (bill.lco_id !== lcoId) {
        showToast('Access denied: Bill does not belong to your account.', 'error');
        return;
      }

      // Verify amount is positive
      if (isNaN(amount) || amount <= 0) {
        showToast('Payment amount must be greater than zero.', 'error');
        return;
      }

      // Verify amount does not exceed outstanding balance
      var outstanding = Number(bill.amount) - Number(bill.paid_amount);
      if (amount > outstanding + 0.001) {
        showToast('Payment amount (₹' + amount.toFixed(2) + ') cannot exceed outstanding balance (₹' + outstanding.toFixed(2) + ').', 'error');
        return;
      }

      var confirmBtn = document.getElementById('recPayConfirmBtn');
      if (confirmBtn.disabled) return;
      if (!Number.isFinite(amount) || Math.abs(amount*100-Math.round(amount*100))>1e-6) {
        showToast('Enter a valid amount with up to two decimal places.', 'error'); return;
      }
      if (ref && allPayments.some(p => p.transaction_reference && p.transaction_reference.trim().toLowerCase() === ref.toLowerCase())) {
        showToast('This transaction reference is already recorded.', 'error'); return;
      }
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = '<span class="lco-spinner"></span> Recording…';

      // Validate bill selection against the inline error element
      var recBillErr = document.getElementById('recPayBillSelect-error');
      if (recBillErr) recBillErr.classList.toggle('visible', !billId);

      try {
        // Single atomic RPC: inserts the payment and updates the bill together
        var { data: rpcData, error: rpcErr } = await sb.rpc('record_customer_payment', {
          p_bill_id: bill.id,
          p_amount: amount,
          p_payment_method: method,
          p_payment_date: new Date().toISOString(),
          p_notes: notes || null,
          p_transaction_reference: ref || null
        });

        if (rpcErr) throw rpcErr;
        if (rpcData && rpcData.ok === false) throw new Error(rpcData.error || 'Failed to record payment.');
        var rpcPaymentNumber = rpcData ? rpcData.payment_number : '';

        showToast('Payment recorded successfully! Receipt #: ' + rpcPaymentNumber, 'success');
        modal.classList.remove('visible');
        form.reset();
        await loadBillingData();

      } catch (err) {
        console.error('Record payment error:', err);
        showToast('Failed to record payment. ' + (err.message || ''), 'error');
      } finally {
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Record Payment';
      }
    });
  }

  function openRecordPaymentModalForBill(billId) {
    var modal = document.getElementById('recordPaymentModal');
    var billSelect = document.getElementById('recPayBillSelect');
    if (!modal || !billSelect) return;

    var pendingBills = allBills.filter(function (b) { return b.status === 'PENDING' || b.status === 'OVERDUE'; });

    if (pendingBills.length === 0) {
      showToast('No pending or overdue bills to pay.', 'warning');
      return;
    }

    billSelect.innerHTML = '<option value="">Select pending bill…</option>' +
      pendingBills.map(function (b) {
        var custName = b.customers ? b.customers.full_name : 'Customer';
        var due = Number(b.amount) - Number(b.paid_amount);
        return '<option value="' + b.id + '">' + esc(b.bill_number) + ' — ' + esc(custName) + ' (Due: ₹' + due.toFixed(2) + ')</option>';
      }).join('');

    if (billId) {
      billSelect.value = billId;
      var bill = pendingBills.find(function (b) { return b.id === billId; });
      if (bill) {
        var due = Number(bill.amount) - Number(bill.paid_amount);
        document.getElementById('recPayAmount').value = due > 0 ? due.toFixed(2) : bill.amount;
      }
    }

    modal.classList.add('visible');
  }


  /* ══════════════════════════════════════════════
     PHASE 9: SERVICE REQUESTS & COMPLAINT LOGIC
     ══════════════════════════════════════════════ */

  async function loadRequests() {
    var tbody = document.getElementById('lcoRequestsTableBody');
    try {
      var { data, error } = await sb.from('service_requests')
        .select('*, customers(full_name, phone, customer_id)')
        .eq('lco_id', lcoId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      allRequests = data || [];

      // Update sidebar nav count badge for OPEN/IN_PROGRESS requests
      var activeReqs = allRequests.filter(function (r) {
        return r.status === 'OPEN' || r.status === 'IN_PROGRESS';
      }).length;

      var countEl = document.getElementById('lcoRequestCount');
      if (countEl) {
        countEl.textContent = activeReqs;
        countEl.style.display = activeReqs > 0 ? '' : 'none';
      }

      renderRequestsTable();

    } catch (err) {
      console.error('Load service requests error:', err);
      showToast('Failed to load service requests.', 'error');
      if (tbody) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:32px; color:var(--red);">Error loading service requests.</td></tr>';
      }
    }
  }

  function renderRequestsTable() {
    var tbody = document.getElementById('lcoRequestsTableBody');
    if (!tbody) return;

    var filtered = getFilteredRequests();

    if (filtered.length === 0) {
      var msg = currentReqSearch ? 'No service requests match your search.' : 'No service requests found.';
      tbody.innerHTML = '<tr><td colspan="9"><div class="lco-empty"><div class="lco-empty-icon">🛠️</div><h3>' + msg + '</h3><p>Customer service complaints will appear here automatically when submitted.</p></div></td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (req) {
      var custName = req.customers ? req.customers.full_name : '—';
      var custPhone = req.customers ? req.customers.phone : '—';
      var techName = req.assigned_technician_name ? esc(req.assigned_technician_name) : '<span style="color:#94A3B8;">Unassigned</span>';

      return '<tr>' +
        '<td data-label="Ticket #"><strong>' + esc(req.request_id) + '</strong></td>' +
        '<td data-label="Customer">' + esc(custName) + '</td>' +
        '<td data-label="Phone">' + esc(custPhone) + '</td>' +
        '<td data-label="Category">' + esc(formatReqCategory(req.category)) + '</td>' +
        '<td data-label="Priority">' + renderReqPriorityBadge(req.priority) + '</td>' +
        '<td data-label="Status">' + renderReqStatusBadge(req.status) + '</td>' +
        '<td data-label="Technician">' + techName + '</td>' +
        '<td data-label="Date">' + formatDate(req.created_at) + '</td>' +
        '<td data-label="Action"><button class="lco-action-btn manage-req-btn" data-id="' + req.id + '">Manage</button></td>' +
        '</tr>';
    }).join('');

    tbody.querySelectorAll('.manage-req-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var req = allRequests.find(function (r) { return r.id === btn.dataset.id; });
        if (req) openManageRequestModal(req);
      });
    });
  }

  function getFilteredRequests() {
    return allRequests.filter(function (req) {
      // Status filter
      if (currentReqStatusFilter !== 'ALL' && req.status !== currentReqStatusFilter) return false;

      // Priority filter
      if (currentReqPriorityFilter !== 'ALL' && req.priority !== currentReqPriorityFilter) return false;

      // Category filter
      if (currentReqCategoryFilter !== 'ALL' && req.category !== currentReqCategoryFilter) return false;

      // Search query filter
      if (currentReqSearch) {
        var custName = req.customers ? req.customers.full_name : '';
        var custPhone = req.customers ? req.customers.phone : '';
        var custCode = req.customers ? req.customers.customer_id : '';
        var haystack = [
          req.request_id,
          custName,
          custPhone,
          custCode,
          req.subject,
          req.description,
          req.assigned_technician_name,
          req.assigned_technician_phone,
          req.resolution_notes,
          req.category
        ].filter(Boolean).join(' ').toLowerCase();

        return haystack.indexOf(currentReqSearch) !== -1;
      }

      return true;
    });
  }

  function setupRequestListeners() {
    var searchInput = document.getElementById('lcoReqSearchInput');
    if (searchInput) {
      var timer;
      searchInput.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          currentReqSearch = searchInput.value.trim().toLowerCase();
          renderRequestsTable();
        }, 250);
      });
    }

    var statusGroup = document.getElementById('lcoReqStatusFilterGroup');
    if (statusGroup) {
      statusGroup.querySelectorAll('.lco-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          currentReqStatusFilter = btn.dataset.status;
          statusGroup.querySelectorAll('.lco-filter-btn').forEach(function (b) { b.classList.remove('active'); });
          btn.classList.add('active');
          renderRequestsTable();
        });
      });
    }

    var prioritySelect = document.getElementById('lcoReqPriorityFilter');
    if (prioritySelect) {
      prioritySelect.addEventListener('change', function () {
        currentReqPriorityFilter = prioritySelect.value;
        renderRequestsTable();
      });
    }

    var categorySelect = document.getElementById('lcoReqCategoryFilter');
    if (categorySelect) {
      categorySelect.addEventListener('change', function () {
        currentReqCategoryFilter = categorySelect.value;
        renderRequestsTable();
      });
    }
  }

  function setupManageRequestModal() {
    var modal = document.getElementById('manageRequestModal');
    var form = document.getElementById('manageRequestForm');
    var cancelBtn = document.getElementById('manageReqCancelBtn');
    var techSelect = document.getElementById('manageReqTechSelect');

    if (!modal || !form) return;

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () { modal.classList.remove('visible'); });
    }

    if (techSelect) {
      techSelect.addEventListener('change', function () {
        var selectedId = techSelect.value;
        if (selectedId) {
          var tech = allTechnicians.find(function (t) { return t.id === selectedId; });
          if (tech) {
            document.getElementById('manageReqTechName').value = tech.full_name || '';
            document.getElementById('manageReqTechPhone').value = tech.phone || '';
          }
        } else {
          document.getElementById('manageReqTechName').value = '';
          document.getElementById('manageReqTechPhone').value = '';
        }
      });
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();

      var reqId = document.getElementById('manageReqDbId').value;
      var status = document.getElementById('manageReqStatus').value;
      var priority = document.getElementById('manageReqPriority').value;
      var selectedTechId = techSelect ? (techSelect.value || null) : null;
      var techName = document.getElementById('manageReqTechName').value.trim();
      var techPhone = document.getElementById('manageReqTechPhone').value.trim();
      var techNotes = document.getElementById('manageReqTechNotes').value.trim();
      var resNotes = document.getElementById('manageReqResolutionNotes').value.trim();
      var adminNotes = document.getElementById('manageReqAdminNotes').value.trim();

      var req = allRequests.find(function (r) { return r.id === reqId; });
      if (!req) {
        showToast('Invalid request selection.', 'error');
        return;
      }

      var confirmBtn = document.getElementById('manageReqConfirmBtn');
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = '<span class="lco-spinner"></span> Saving…';

      try {
        var isResolvedOrClosed = (status === 'RESOLVED' || status === 'CLOSED' || status === 'CANCELLED');
        var resolvedAt = isResolvedOrClosed ? (req.resolved_at || new Date().toISOString()) : null;

        var updatePayload = {
          status: status,
          priority: priority,
          assigned_technician_id: selectedTechId,
          assigned_technician_name: techName || null,
          assigned_technician_phone: techPhone || null,
          technician_notes: techNotes || null,
          resolution_notes: resNotes || null,
          admin_notes: adminNotes || null,
          resolved_at: resolvedAt
        };

        var { error } = await sb.from('service_requests')
          .update(updatePayload)
          .eq('id', reqId)
          .eq('lco_id', lcoId);

        if (error) throw error;

        showToast('Service Request ' + req.request_id + ' updated successfully!', 'success');
        modal.classList.remove('visible');
        form.reset();

        // Reload request list, notifications, and overview stats
        await loadRequests();
        await loadNotifications();
        await loadStats();

      } catch (err) {
        console.error('Update service request error:', err);
        showToast(err.message || 'Failed to update service request.', 'error');
      } finally {
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Save Updates';
      }
    });
  }

  function openManageRequestModal(req) {
    var modal = document.getElementById('manageRequestModal');
    if (!modal) return;

    document.getElementById('manageReqDbId').value = req.id;
    document.getElementById('manageReqHeaderId').textContent = req.request_id;
    document.getElementById('manageReqCustName').textContent = req.customers ? req.customers.full_name : 'Customer';
    document.getElementById('manageReqCustPhone').textContent = req.customers ? req.customers.phone : '—';
    document.getElementById('manageReqCategory').textContent = formatReqCategory(req.category);
    document.getElementById('manageReqSubject').textContent = req.subject;
    document.getElementById('manageReqDescription').textContent = req.description;
    document.getElementById('manageReqDate').textContent = 'Raised on: ' + formatDateFull(req.created_at);

    document.getElementById('manageReqStatus').value = req.status || 'OPEN';
    document.getElementById('manageReqPriority').value = req.priority || 'MEDIUM';

    // Populate active technician dropdown
    var techSelect = document.getElementById('manageReqTechSelect');
    if (techSelect) {
      techSelect.innerHTML = '<option value="">-- Unassigned --</option>' +
        allTechnicians.filter(function (t) { return t.status === 'ACTIVE'; }).map(function (t) {
          return '<option value="' + t.id + '">' + esc(t.full_name) + ' (' + esc(t.technician_id) + ')</option>';
        }).join('');
      techSelect.value = req.assigned_technician_id || '';
    }

    document.getElementById('manageReqTechName').value = req.assigned_technician_name || '';
    document.getElementById('manageReqTechPhone').value = req.assigned_technician_phone || '';
    document.getElementById('manageReqTechNotes').value = req.technician_notes || '';
    document.getElementById('manageReqResolutionNotes').value = req.resolution_notes || '';
    document.getElementById('manageReqAdminNotes').value = req.admin_notes || '';

    modal.classList.add('visible');
  }

  function formatReqCategory(cat) {
    var map = {
      'NO_SIGNAL': 'No Signal / TV Blackout',
      'SLOW_INTERNET': 'Slow Internet Speed',
      'NO_INTERNET': 'No Internet Connection',
      'BILLING_ISSUE': 'Billing / Payment Query',
      'HARDWARE_FAULT': 'Hardware / Box Fault',
      'NEW_CONNECTION': 'New Connection',
      'RELOCATION': 'Relocation',
      'OTHER': 'Other Complaint'
    };
    return map[cat] || cat || 'General Query';
  }

  function renderReqPriorityBadge(priority) {
    var p = priority || 'MEDIUM';
    var cls = p.toLowerCase();
    return '<span class="lco-badge priority-' + cls + '">' + p + '</span>';
  }

  function renderReqStatusBadge(status) {
    var s = status || 'OPEN';
    var cls = 'pending';
    if (s === 'OPEN') cls = 'pending';
    else if (s === 'IN_PROGRESS') cls = 'active';
    else if (s === 'RESOLVED') cls = 'active';
    else if (s === 'CLOSED') cls = 'inactive';
    else if (s === 'CANCELLED') cls = 'expired';
    return '<span class="lco-badge ' + cls + '">' + s + '</span>';
  }


  /* ══════════════════════════════════════════════
     PHASE 10: TECHNICIAN MANAGEMENT LOGIC
     ══════════════════════════════════════════════ */

  async function loadTechnicians() {
    var tbody = document.getElementById('lcoTechniciansTableBody');
    try {
      var { data, error } = await sb.from('technicians')
        .select('*')
        .eq('lco_id', lcoId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      allTechnicians = data || [];

      updateTechnicianStats();
      renderTechniciansTable();

    } catch (err) {
      console.error('Load technicians error:', err);
      showToast('Failed to load field technicians.', 'error');
      if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:32px; color:var(--red);">Error loading field technicians.</td></tr>';
      }
    }
  }

  function updateTechnicianStats() {
    var total = allTechnicians.length;
    var active = allTechnicians.filter(function (t) { return t.status === 'ACTIVE'; }).length;
    var activated = allTechnicians.filter(function (t) { return t.invitation_status === 'ACTIVATED' || t.user_id; }).length;
    var pending = allTechnicians.filter(function (t) { return t.invitation_status === 'INVITED' || t.invitation_status === 'PENDING'; }).length;

    var totalEl = document.getElementById('lcoTechStatTotal');
    if (totalEl) totalEl.textContent = total;

    var activeEl = document.getElementById('lcoTechStatActive');
    if (activeEl) activeEl.textContent = active;

    var actEl = document.getElementById('lcoTechStatActivated');
    if (actEl) actEl.textContent = activated;

    var pendEl = document.getElementById('lcoTechStatPending');
    if (pendEl) pendEl.textContent = pending;

    var countBadge = document.getElementById('lcoTechCount');
    if (countBadge) {
      countBadge.textContent = total;
      countBadge.style.display = total > 0 ? '' : 'none';
    }
  }

  function renderTechniciansTable() {
    var tbody = document.getElementById('lcoTechniciansTableBody');
    if (!tbody) return;

    var filtered = getFilteredTechnicians();

    if (filtered.length === 0) {
      var msg = currentTechSearch ? 'No technicians match your search.' : 'No field technicians added yet.';
      tbody.innerHTML = '<tr><td colspan="7"><div class="lco-empty"><div class="lco-empty-icon">👷</div><h3>' + msg + '</h3>' +
        (currentTechSearch ? '' : '<button class="lco-quick-btn primary" id="emptyAddTechBtn">+ Add Technician</button>') +
        '</div></td></tr>';

      var emptyBtn = document.getElementById('emptyAddTechBtn');
      if (emptyBtn) {
        emptyBtn.addEventListener('click', openAddTechModal);
      }
      return;
    }

    tbody.innerHTML = filtered.map(function (tech) {
      var inviteBadge = renderTechInviteBadge(tech);
      var statusBadge = renderStatusBadge(tech.status);

      var inviteActionBtn = '';
      if (tech.invitation_status === 'ACTIVATED' || tech.user_id) {
        inviteActionBtn = '<span style="font-size:12px; color:#10B981; font-weight:600;">✓ Active</span>';
      } else {
        var label = tech.invitation_status === 'INVITED' ? 'Resend Invite' : 'Send Invite';
        inviteActionBtn = '<button class="lco-action-btn invite-tech-btn" data-id="' + tech.id + '">' + label + '</button>';
      }

      var statusToggleBtn = tech.status === 'ACTIVE'
        ? '<button class="lco-action-btn deactivate-tech-btn" data-id="' + tech.id + '" style="background:#FFF1F2; color:#E11D48; border-color:#FECDD3;">Deactivate</button>'
        : '<button class="lco-action-btn activate-tech-btn" data-id="' + tech.id + '" style="background:#F0FDF4; color:#16A34A; border-color:#BBF7D0;">Activate</button>';

      return '<tr>' +
        '<td data-label="Tech ID"><strong>' + esc(tech.technician_id) + '</strong></td>' +
        '<td data-label="Full Name">' + esc(tech.full_name) + '</td>' +
        '<td data-label="Contact Info"><div>📞 ' + esc(tech.phone) + '</div><div style="font-size:12px; color:var(--slate);">✉️ ' + esc(tech.email) + '</div></td>' +
        '<td data-label="Status">' + statusBadge + '</td>' +
        '<td data-label="Invitation">' + inviteBadge + '</td>' +
        '<td data-label="Date Joined">' + formatDate(tech.created_at) + '</td>' +
        '<td data-label="Action"><div style="display:flex; gap:6px; flex-wrap:wrap;">' + inviteActionBtn + ' ' + statusToggleBtn + '</div></td>' +
        '</tr>';
    }).join('');

    tbody.querySelectorAll('.invite-tech-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendTechnicianInvite(btn.dataset.id, btn);
      });
    });

    tbody.querySelectorAll('.deactivate-tech-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        toggleTechnicianStatus(btn.dataset.id, 'INACTIVE');
      });
    });

    tbody.querySelectorAll('.activate-tech-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        toggleTechnicianStatus(btn.dataset.id, 'ACTIVE');
      });
    });
  }

  function renderTechInviteBadge(tech) {
    if (tech.user_id || tech.invitation_status === 'ACTIVATED') {
      return '<span class="lco-badge active">✓ Activated</span>';
    } else if (tech.invitation_status === 'INVITED') {
      return '<span class="lco-badge pending">📩 Invited</span>';
    } else if (tech.invitation_status === 'FAILED') {
      return '<span class="lco-badge expired">⚠️ Failed</span>';
    }
    return '<span class="lco-badge pending">⏳ Pending</span>';
  }

  function getFilteredTechnicians() {
    return allTechnicians.filter(function (tech) {
      if (currentTechStatusFilter !== 'ALL' && tech.status !== currentTechStatusFilter) return false;

      if (currentTechInviteFilter !== 'ALL') {
        var invStatus = tech.user_id || tech.invitation_status === 'ACTIVATED' ? 'ACTIVATED' : (tech.invitation_status || 'PENDING');
        if (invStatus !== currentTechInviteFilter) return false;
      }

      if (currentTechSearch) {
        var haystack = [
          tech.technician_id,
          tech.full_name,
          tech.phone,
          tech.email,
          tech.status
        ].filter(Boolean).join(' ').toLowerCase();
        return haystack.indexOf(currentTechSearch) !== -1;
      }

      return true;
    });
  }

  function setupTechnicianListeners() {
    var searchInput = document.getElementById('lcoTechSearchInput');
    if (searchInput) {
      var timer;
      searchInput.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          currentTechSearch = searchInput.value.trim().toLowerCase();
          renderTechniciansTable();
        }, 250);
      });
    }

    var statusSelect = document.getElementById('lcoTechStatusFilter');
    if (statusSelect) {
      statusSelect.addEventListener('change', function () {
        currentTechStatusFilter = statusSelect.value;
        renderTechniciansTable();
      });
    }

    var inviteSelect = document.getElementById('lcoTechInviteFilter');
    if (inviteSelect) {
      inviteSelect.addEventListener('change', function () {
        currentTechInviteFilter = inviteSelect.value;
        renderTechniciansTable();
      });
    }

    var openAddBtn = document.getElementById('openAddTechBtn');
    if (openAddBtn) {
      openAddBtn.addEventListener('click', openAddTechModal);
    }
  }

  function setupAddTechModal() {
    var modal = document.getElementById('addTechModal');
    var form = document.getElementById('addTechForm');
    var cancelBtn = document.getElementById('addTechCancelBtn');

    if (!modal || !form) return;

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () { modal.classList.remove('visible'); });
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();

      var name = document.getElementById('addTechName').value.trim();
      var phone = document.getElementById('addTechPhone').value.trim();
      var email = document.getElementById('addTechEmail').value.trim().toLowerCase();

      var confirmBtn = document.getElementById('addTechConfirmBtn');
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = '<span class="lco-spinner"></span> Saving…';

      try {
        var { data: newTech, error } = await sb.from('technicians')
          .insert({
            lco_id: lcoId,
            full_name: name,
            phone: phone,
            email: email,
            status: 'ACTIVE'
          })
          .select()
          .single();

        if (error) throw error;

        var inviteRes = await invokeTechnicianInvite(newTech.id);
        if (inviteRes.ok) {
          showToast('Technician ' + newTech.technician_id + ' created and invitation email sent!', 'success');
        } else {
          console.error('Technician invite failed:', inviteRes.error);
          showToast('Technician ' + newTech.technician_id + ' created, but the invitation email failed — open the technician and use Resend Invite.', 'warning');
        }
        modal.classList.remove('visible');
        form.reset();

        await loadTechnicians();

      } catch (err) {
        console.error('Add technician error:', err);
        showToast(err.message || 'Failed to add technician.', 'error');
      } finally {
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Save & Send Invite';
      }
    });
  }

  function openAddTechModal() {
    var modal = document.getElementById('addTechModal');
    if (modal) modal.classList.add('visible');
  }

  async function invokeTechnicianInvite(techId) {
    var { data, error } = await sb.functions.invoke('send-technician-invitation', {
      body: { technician_id: techId }
    });
    if (error) return { ok: false, error: error };
    if (data && data.ok) return { ok: true };
    return { ok: false, error: new Error(data ? (data.error || 'Invitation delivery failed.') : 'Invitation failed.') };
  }

  async function sendTechnicianInvite(techId, btn) {
    if (!sb) return;

    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="lco-spinner"></span> Sending…';
    }

    try {
      var { data, error } = await sb.functions.invoke('send-technician-invitation', {
        body: { technician_id: techId }
      });

      if (error) throw error;

      if (data && data.ok) {
        showToast('Technician invitation email sent successfully!', 'success');
        await loadTechnicians();
      } else {
        throw new Error(data ? (data.error || 'Invitation delivery failed.') : 'Invitation failed.');
      }
    } catch (err) {
      console.error('Send technician invite error:', err);
      showToast('Failed to send technician invitation: ' + (err.message || ''), 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Resend Invite';
      }
    }
  }

  async function toggleTechnicianStatus(techId, newStatus) {
    try {
      var { error } = await sb.from('technicians')
        .update({ status: newStatus })
        .eq('id', techId)
        .eq('lco_id', lcoId);

      if (error) throw error;

      showToast('Technician status updated to ' + newStatus, 'success');
      await loadTechnicians();
    } catch (err) {
      console.error('Toggle technician status error:', err);
      showToast(err.message || 'Failed to update technician status.', 'error');
    }
  }


  /* ══════════════════════════════════════════════
     UTILITY FUNCTIONS
     ══════════════════════════════════════════════ */

  // Local (IST) calendar date as YYYY-MM-DD. NEVER derive a date-only
  // value from toISOString() - that is UTC, so between 00:00 and 05:30
  // IST it returns yesterday (develop1 fix for the UTC date bugs).
  function localDateStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function esc(str) {
    if (!str) return '';
    var d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  function renderStatusBadge(status) {
    var cls = 'active';
    var label = status || 'ACTIVE';
    if (status === 'INACTIVE') cls = 'inactive';
    else if (status === 'SUSPENDED') cls = 'suspended';
    else if (status === 'EXPIRED') cls = 'expired';
    else if (status === 'CANCELLED') cls = 'cancelled';
    else if (status === 'PENDING') cls = 'pending';
    else if (status === 'OVERDUE') cls = 'expired';
    else if (status === 'DISCONNECTED') cls = 'disconnected';
    return '<span class="lco-badge ' + cls + '">' + label + '</span>';
  }

  function renderServiceTag(serviceType) {
    var cls = '';
    if (serviceType === 'Broadband' || serviceType === 'Wi-Fi') cls = ' broadband';
    else if (serviceType === 'Both') cls = ' both';
    return '<span class="lco-service-tag' + cls + '">' + esc(serviceType || '—') + '</span>';
  }

  function parseLocalDate(dateStr) {
    if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
      var parts = dateStr.trim().split('-');
      return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    }
    return new Date(dateStr);
  }

  function formatDate(dateStr) {
    if (!dateStr) return '—';
    try {
      var d = parseLocalDate(dateStr);
      return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) {
      return dateStr;
    }
  }

  function formatDateFull(dateStr) {
    if (!dateStr) return '—';
    try {
      var d = parseLocalDate(dateStr);
      return d.toLocaleDateString('en-IN', {
        day: 'numeric', month: 'long', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      });
    } catch (e) {
      return dateStr;
    }
  }


  /* ══════════════════════════════════════════════
     PHASE 12 BATCH 2: LCO ANALYTICS DASHBOARD LOGIC
     ══════════════════════════════════════════════ */

  var currentAnalyticsDatePreset = 'all_time';
  var analyticsDateFrom = null;
  var analyticsDateTo = null;
  var analyticsData = {
    overview: null,
    payment: null,
    serviceRequest: null,
    technician: null
  };

  function setupAnalyticsListeners() {
    var presetSelect = document.getElementById('lcoAnalyticsDatePreset');
    var customWrap = document.getElementById('lcoAnalyticsCustomDatesWrap');
    var applyBtn = document.getElementById('lcoAnalyticsApplyCustomBtn');
    var refreshBtn = document.getElementById('lcoAnalyticsRefreshBtn');

    if (presetSelect) {
      presetSelect.addEventListener('change', function () {
        currentAnalyticsDatePreset = presetSelect.value;
        if (currentAnalyticsDatePreset === 'custom') {
          if (customWrap) customWrap.style.display = 'flex';
        } else {
          if (customWrap) customWrap.style.display = 'none';
          updateAnalyticsDateBounds(currentAnalyticsDatePreset);
          loadAnalyticsDashboard();
        }
      });
    }

    if (applyBtn) {
      applyBtn.addEventListener('click', function () {
        var fromVal = document.getElementById('lcoAnalyticsDateFrom').value;
        var toVal = document.getElementById('lcoAnalyticsDateTo').value;

        if (!fromVal || !toVal) {
          showToast('Please select both From and To dates.', 'error');
          return;
        }
        if (fromVal > toVal) {
          showToast('Invalid date range: From date must be before or on the To date.', 'error');
          return;
        }

        analyticsDateFrom = new Date(fromVal + 'T00:00:00').toISOString();
        analyticsDateTo = new Date(toVal + 'T23:59:59.999').toISOString();

        loadAnalyticsDashboard();
      });
    }

    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () {
        loadAnalyticsDashboard();
      });
    }
  }

  function updateAnalyticsDateBounds(preset) {
    var now = new Date();

    if (preset === 'all_time') {
      analyticsDateFrom = null;
      analyticsDateTo = null;
    } else if (preset === 'this_month') {
      var firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      analyticsDateFrom = firstDay.toISOString();
      analyticsDateTo = now.toISOString();
    } else if (preset === 'last_month') {
      var prevMonthFirst = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      var prevMonthLast = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      analyticsDateFrom = prevMonthFirst.toISOString();
      analyticsDateTo = prevMonthLast.toISOString();
    } else if (preset === 'last_3_months') {
      var threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, 1);
      analyticsDateFrom = threeMonthsAgo.toISOString();
      analyticsDateTo = now.toISOString();
    } else if (preset === 'this_year') {
      var yearFirst = new Date(now.getFullYear(), 0, 1);
      analyticsDateFrom = yearFirst.toISOString();
      analyticsDateTo = now.toISOString();
    }
  }

  async function loadAnalyticsDashboard() {
    var loadingEl = document.getElementById('lcoAnalyticsLoading');
    var contentEl = document.getElementById('lcoAnalyticsContent');
    var errorEl = document.getElementById('lcoAnalyticsError');

    if (loadingEl) loadingEl.style.display = 'block';
    if (contentEl) contentEl.style.opacity = '0.4';
    if (errorEl) errorEl.style.display = 'none';

    try {
      var params = {};
      if (analyticsDateFrom) params.p_date_from = analyticsDateFrom;
      if (analyticsDateTo) params.p_date_to = analyticsDateTo;

      var [overviewRes, paymentRes, srRes, techRes] = await Promise.all([
        sb.rpc('get_lco_analytics_overview', params),
        sb.rpc('get_lco_payment_analytics', params),
        sb.rpc('get_lco_service_request_analytics', params),
        sb.rpc('get_lco_technician_analytics')
      ]);

      if (overviewRes.error) throw overviewRes.error;
      if (paymentRes.error) throw paymentRes.error;
      if (srRes.error) throw srRes.error;
      if (techRes.error) throw techRes.error;

      analyticsData.overview = overviewRes.data || {};
      analyticsData.payment = paymentRes.data || {};
      analyticsData.serviceRequest = srRes.data || {};
      analyticsData.technician = techRes.data || {};

      renderAnalyticsOverview(analyticsData.overview);
      renderPaymentAnalytics(analyticsData.payment);
      renderServiceRequestAnalytics(analyticsData.serviceRequest);
      renderTechnicianAnalytics(analyticsData.technician);

    } catch (err) {
      console.error('Load analytics error:', err);
      if (errorEl) {
        var msgEl = document.getElementById('lcoAnalyticsErrorMessage');
        if (msgEl) msgEl.textContent = err.message || 'Failed to fetch analytics data from server.';
        errorEl.style.display = 'block';
      }
      showToast('Failed to load analytics data: ' + (err.message || ''), 'error');
    } finally {
      if (loadingEl) loadingEl.style.display = 'none';
      if (contentEl) contentEl.style.opacity = '1';
    }
  }

  /* 1. OVERVIEW RENDERER */
  function renderAnalyticsOverview(overview) {
    if (!overview) return;

    // Customer metrics
    var cust = overview.customers || {};
    var totalCust = cust.total || 0;
    var activeCust = cust.active || 0;
    var newCust = cust.new_in_range || 0;
    var inactiveCust = Math.max(0, totalCust - activeCust);

    var elTotal = document.getElementById('anCustTotal');
    if (elTotal) elTotal.textContent = totalCust;

    var elActive = document.getElementById('anCustActive');
    if (elActive) elActive.textContent = activeCust;

    var elNew = document.getElementById('anCustNew');
    if (elNew) elNew.textContent = newCust;

    var elInactive = document.getElementById('anCustInactive');
    if (elInactive) elInactive.textContent = inactiveCust;

    // Billing & Revenue metrics
    var bill = overview.billing || {};
    var elBillTotal = document.getElementById('anBillTotal');
    if (elBillTotal) elBillTotal.textContent = formatCurrency(bill.total_billed_amount);

    var elBillPaid = document.getElementById('anBillPaid');
    if (elBillPaid) elBillPaid.textContent = formatCurrency(bill.total_paid_amount);

    var elBillPending = document.getElementById('anBillPending');
    if (elBillPending) elBillPending.textContent = formatCurrency(bill.total_pending_amount);

    var elBillOverdue = document.getElementById('anBillOverdue');
    if (elBillOverdue) elBillOverdue.textContent = formatCurrency(bill.total_overdue_amount);
  }

  /* 2. PAYMENT ANALYTICS RENDERER */
  function renderPaymentAnalytics(payData) {
    if (!payData) return;

    var methodContainer = document.getElementById('anPaymentMethodList');
    var trendContainer = document.getElementById('anPaymentTrendChart');

    // Methods breakdown — SQL returns by_method as {"CASH": {"count": n, "amount": x}, ...}
    var byMethod = payData.by_method || {};
    var methods = Object.keys(byMethod).map(function (k) {
      var entry = byMethod[k] || {};
      return { method: k, count: entry.count || 0, amount: entry.amount || 0 };
    });
    var totalAmount = payData.total_amount || 0;

    if (!methodContainer) return;

    if (methods.length === 0 || totalAmount === 0) {
      methodContainer.innerHTML = '<div class="lco-empty-inline">No payment data recorded for this period.</div>';
    } else {
      var methodLabels = {
        'CASH': '💵 Cash',
        'UPI': '📱 UPI / QR Code',
        'ONLINE': '💳 Online Gateway',
        'BANK_TRANSFER': '🏛️ Bank Transfer',
        'CHEQUE': '📝 Cheque',
        'OTHER': '📑 Other'
      };

      methodContainer.innerHTML = methods.map(function (m) {
        var pct = totalAmount > 0 ? Math.round((m.amount / totalAmount) * 100) : 0;
        var label = methodLabels[m.method] || ('📑 ' + m.method);
        return '<div class="lco-analytics-method-item">' +
          '<div class="lco-analytics-method-info">' +
          '<span>' + esc(label) + ' <span style="color:var(--slate); font-size:12px;">(' + m.count + ')</span></span>' +
          '<span><strong>' + formatCurrency(m.amount) + '</strong> <span style="color:var(--slate); font-size:11px;">(' + pct + '%)</span></span>' +
          '</div>' +
          '<div class="lco-analytics-bar-track">' +
          '<div class="lco-analytics-bar-fill" style="width:' + pct + '%;"></div>' +
          '</div>' +
          '</div>';
      }).join('');
    }

    // Monthly Trend
    if (!trendContainer) return;

    var monthly = payData.monthly_trend || [];
    if (monthly.length === 0) {
      trendContainer.innerHTML = '<div class="lco-empty-inline">No monthly revenue trend data available.</div>';
    } else {
      var maxAmount = Math.max.apply(Math, monthly.map(function (m) { return m.amount; })) || 1;

      trendContainer.innerHTML = monthly.map(function (m) {
        var heightPct = Math.max(10, Math.round((m.amount / maxAmount) * 100));
        var monthStr = m.month || '';
        var shortMonth = monthStr;
        try {
          var parts = monthStr.split('-');
          if (parts.length === 2) {
            var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, 1);
            shortMonth = d.toLocaleDateString('en-IN', { month: 'short' });
          }
        } catch (e) {}

        return '<div class="lco-analytics-trend-bar-group" title="' + monthStr + ': ' + formatCurrency(m.amount) + ' (' + m.count + ' payments)">' +
          '<div class="lco-analytics-trend-bar-track">' +
          '<div class="lco-analytics-trend-bar-fill" style="height:' + heightPct + '%;"></div>' +
          '</div>' +
          '<span class="lco-analytics-trend-bar-label">' + shortMonth + '</span>' +
          '</div>';
      }).join('');
    }
  }

  /* 3. SERVICE REQUEST ANALYTICS RENDERER */
  function renderServiceRequestAnalytics(srData) {
    if (!srData) return;

    var statusContainer = document.getElementById('anSrStatusMeters');
    var priorityContainer = document.getElementById('anSrPriorityMeters');
    var catContainer = document.getElementById('anSrCategoryList');
    var trendContainer = document.getElementById('anSrTrendChart');

    var byStatus = srData.by_status || {};
    var byPriority = srData.by_priority || {};
    var byCategory = srData.by_category || {};
    var totalRequests = srData.total || 0;

    // Status Meters
    if (statusContainer) {
      var statusBadges = [
        { key: 'OPEN', label: 'Open', color: 'var(--amber)' },
        { key: 'IN_PROGRESS', label: 'In Progress', color: 'var(--teal)' },
        { key: 'RESOLVED', label: 'Resolved', color: '#10B981' },
        { key: 'CLOSED', label: 'Closed', color: 'var(--slate)' },
        { key: 'CANCELLED', label: 'Cancelled', color: '#EF4444' }
      ];

      statusContainer.innerHTML = statusBadges.map(function (b) {
        var cnt = byStatus[b.key] || 0;
        var pct = totalRequests > 0 ? Math.round((cnt / totalRequests) * 100) : 0;
        return '<div class="lco-analytics-method-item" style="margin-bottom:8px;">' +
          '<div class="lco-analytics-method-info">' +
          '<span>' + b.label + '</span>' +
          '<span><strong>' + cnt + '</strong> (' + pct + '%)</span>' +
          '</div>' +
          '<div class="lco-analytics-bar-track">' +
          '<div class="lco-analytics-bar-fill" style="width:' + pct + '%; background:' + b.color + ';"></div>' +
          '</div>' +
          '</div>';
      }).join('');
    }

    // Priority Meters
    if (priorityContainer) {
      var priorityBadges = [
        { key: 'URGENT', label: 'Urgent', color: '#DC2626' },
        { key: 'HIGH', label: 'High', color: '#F59E0B' },
        { key: 'MEDIUM', label: 'Medium', color: '#3B82F6' },
        { key: 'LOW', label: 'Low', color: '#6B7280' }
      ];

      priorityContainer.innerHTML = priorityBadges.map(function (b) {
        var cnt = byPriority[b.key] || 0;
        var pct = totalRequests > 0 ? Math.round((cnt / totalRequests) * 100) : 0;
        return '<div class="lco-analytics-method-item" style="margin-bottom:8px;">' +
          '<div class="lco-analytics-method-info">' +
          '<span>' + b.label + '</span>' +
          '<span><strong>' + cnt + '</strong> (' + pct + '%)</span>' +
          '</div>' +
          '<div class="lco-analytics-bar-track">' +
          '<div class="lco-analytics-bar-fill" style="width:' + pct + '%; background:' + b.color + ';"></div>' +
          '</div>' +
          '</div>';
      }).join('');
    }

    // Category Breakdown
    if (catContainer) {
      var catKeys = Object.keys(byCategory);
      if (catKeys.length === 0 || totalRequests === 0) {
        catContainer.innerHTML = '<div class="lco-empty-inline">No complaint categories recorded.</div>';
      } else {
        var catLabels = {
          'NO_SIGNAL': '📺 No Signal / Black Screen',
          'SLOW_INTERNET': '⚡ Slow Internet Speed',
          'NO_INTERNET': '🌐 No Internet Connection',
          'BILLING_ISSUE': '🧾 Billing & Payment Query',
          'HARDWARE_FAULT': '🔌 STB / Router Fault',
          'NEW_CONNECTION': '➕ New Connection Request',
          'RELOCATION': '🏠 Address Relocation',
          'OTHER': '💬 General Support'
        };

        catContainer.innerHTML = catKeys.map(function (k) {
          var cnt = byCategory[k] || 0;
          var pct = totalRequests > 0 ? Math.round((cnt / totalRequests) * 100) : 0;
          var label = catLabels[k] || ('💬 ' + k);
          return '<div class="lco-analytics-category-item">' +
            '<div class="lco-analytics-category-info">' +
            '<span>' + esc(label) + '</span>' +
            '<span><strong>' + cnt + '</strong> (' + pct + '%)</span>' +
            '</div>' +
            '<div class="lco-analytics-bar-track">' +
            '<div class="lco-analytics-bar-fill" style="width:' + pct + '%;"></div>' +
            '</div>' +
            '</div>';
        }).join('');
      }
    }

    // Monthly Request Volume Trend
    if (trendContainer) {
      var monthly = srData.monthly_trend || [];
      if (monthly.length === 0) {
        trendContainer.innerHTML = '<div class="lco-empty-inline">No monthly request volume data.</div>';
      } else {
        var maxCount = Math.max.apply(Math, monthly.map(function (m) { return m.count; })) || 1;

        trendContainer.innerHTML = monthly.map(function (m) {
          var heightPct = Math.max(10, Math.round((m.count / maxCount) * 100));
          var monthStr = m.month || '';
          var shortMonth = monthStr;
          try {
            var parts = monthStr.split('-');
            if (parts.length === 2) {
              var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, 1);
              shortMonth = d.toLocaleDateString('en-IN', { month: 'short' });
            }
          } catch (e) {}

          return '<div class="lco-analytics-trend-bar-group" title="' + monthStr + ': ' + m.count + ' service requests">' +
            '<div class="lco-analytics-trend-bar-track">' +
            '<div class="lco-analytics-trend-bar-fill" style="height:' + heightPct + '%; background:linear-gradient(180deg, var(--indigo), var(--ink));"></div>' +
            '</div>' +
            '<span class="lco-analytics-trend-bar-label">' + shortMonth + '</span>' +
            '</div>';
        }).join('');
      }
    }
  }

  /* 4. TECHNICIAN ANALYTICS RENDERER */
  function renderTechnicianAnalytics(techData) {
    if (!techData) return;

    // SQL returns flat keys: total / active / inactive / suspended (no nested summary object)
    var summary = techData || {};
    var workload = techData.workload || [];

    var elTotal = document.getElementById('anTechTotal');
    if (elTotal) elTotal.textContent = summary.total || 0;

    var elActive = document.getElementById('anTechActive');
    if (elActive) elActive.textContent = summary.active || 0;

    var elInactive = document.getElementById('anTechInactive');
    if (elInactive) elInactive.textContent = summary.inactive || 0;

    var elSuspended = document.getElementById('anTechSuspended');
    if (elSuspended) elSuspended.textContent = summary.suspended || 0;

    var tbody = document.getElementById('lcoTechWorkloadTableBody');
    if (!tbody) return;

    if (workload.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--slate);">No technicians registered yet.</td></tr>';
      return;
    }

    tbody.innerHTML = workload.map(function (t) {
      return '<tr>' +
        '<td><span class="lco-cust-id">' + esc(t.technician_id || '—') + '</span></td>' +
        '<td><strong>' + esc(t.full_name) + '</strong></td>' +
        '<td>' + renderStatusBadge(t.status) + '</td>' +
        '<td><span class="lco-badge pending">' + (t.assigned_count || 0) + ' assigned</span></td>' +
        '<td><span class="lco-badge active">' + (t.in_progress_count || 0) + ' active</span></td>' +
        '<td><span class="lco-badge active" style="background:#ECFDF5; color:#047857;">' + (t.resolved_count || 0) + ' resolved</span></td>' +
        '</tr>';
    }).join('');
  }

  function formatCurrency(amount) {
    var val = parseFloat(amount) || 0;
    return '₹' + val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }


  /* ══════════════════════════════════════════════
     PHASE 12 BATCH 3B: LCO DETAILED REPORTS LOGIC
     ══════════════════════════════════════════════ */

  var currentReportTab = 'customers';
  var reportFilters = {
    search: '',
    status: '',
    serviceType: '',
    billStatus: '',
    paymentMethod: '',
    category: '',
    priority: '',
    requestStatus: '',
    technicianId: '',
    techStatus: '',
    invitationStatus: '',
    datePreset: 'all_time',
    dateFrom: null,
    dateTo: null,
    limit: 50,
    offset: 0
  };
  var reportState = {
    data: [],
    pagination: { total_records: 0, limit: 50, offset: 0, has_more: false },
    loading: false,
    error: null
  };
  var reportTechniciansList = [];
  var reportSearchDebounceTimeout = null;

  function setupReportListeners() {
    // Sub-tab buttons
    var tabs = document.querySelectorAll('.lco-report-tab');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var selectedTab = tab.dataset.reportTab;
        if (selectedTab === currentReportTab) return;

        currentReportTab = selectedTab;

        // Reset pagination on tab switch
        reportFilters.offset = 0;

        // Toggle active class
        tabs.forEach(function (t) { t.classList.toggle('active', t.dataset.reportTab === selectedTab); });

        // Update toolbar controls visibility
        updateReportToolbarVisibility();

        // Load data
        loadCurrentReport();
      });
    });

    // Search input (debounced)
    var searchInput = document.getElementById('lcoReportSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        if (reportSearchDebounceTimeout) clearTimeout(reportSearchDebounceTimeout);
        reportSearchDebounceTimeout = setTimeout(function () {
          reportFilters.search = searchInput.value.trim();
          reportFilters.offset = 0;
          loadCurrentReport();
        }, 350);
      });
    }

    // Customer Status Filter
    var statusSel = document.getElementById('lcoReportStatusSelect');
    if (statusSel) {
      statusSel.addEventListener('change', function () {
        reportFilters.status = statusSel.value;
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Bill Status Filter
    var billStatusSel = document.getElementById('lcoReportBillStatusSelect');
    if (billStatusSel) {
      billStatusSel.addEventListener('change', function () {
        reportFilters.billStatus = billStatusSel.value;
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Service Type Filter
    var typeSel = document.getElementById('lcoReportServiceTypeSelect');
    if (typeSel) {
      typeSel.addEventListener('change', function () {
        reportFilters.serviceType = typeSel.value;
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Payment Method Filter
    var payMethodSel = document.getElementById('lcoReportPaymentMethodSelect');
    if (payMethodSel) {
      payMethodSel.addEventListener('change', function () {
        reportFilters.paymentMethod = payMethodSel.value;
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Service Request Category Filter
    var catSel = document.getElementById('lcoReportCategorySelect');
    if (catSel) {
      catSel.addEventListener('change', function () {
        reportFilters.category = catSel.value;
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Service Request Priority Filter
    var prioSel = document.getElementById('lcoReportPrioritySelect');
    if (prioSel) {
      prioSel.addEventListener('change', function () {
        reportFilters.priority = prioSel.value;
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Service Request Status Filter
    var reqStatusSel = document.getElementById('lcoReportRequestStatusSelect');
    if (reqStatusSel) {
      reqStatusSel.addEventListener('change', function () {
        reportFilters.requestStatus = reqStatusSel.value;
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Service Request Assigned Technician Filter
    var techSel = document.getElementById('lcoReportTechnicianSelect');
    if (techSel) {
      techSel.addEventListener('change', function () {
        reportFilters.technicianId = techSel.value;
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Technician Status Filter
    var techStatusSel = document.getElementById('lcoReportTechStatusSelect');
    if (techStatusSel) {
      techStatusSel.addEventListener('change', function () {
        reportFilters.techStatus = techStatusSel.value;
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Technician Invitation Status Filter
    var invStatusSel = document.getElementById('lcoReportInvitationStatusSelect');
    if (invStatusSel) {
      invStatusSel.addEventListener('change', function () {
        reportFilters.invitationStatus = invStatusSel.value;
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Date Preset Filter
    var datePresetSel = document.getElementById('lcoReportDatePresetSelect');
    var customDatesWrap = document.getElementById('lcoReportCustomDatesWrap');
    var applyCustomBtn = document.getElementById('lcoReportApplyCustomDateBtn');

    if (datePresetSel) {
      datePresetSel.addEventListener('change', function () {
        reportFilters.datePreset = datePresetSel.value;
        if (reportFilters.datePreset === 'custom') {
          if (customDatesWrap) customDatesWrap.style.display = 'flex';
        } else {
          if (customDatesWrap) customDatesWrap.style.display = 'none';
          updateReportDateBounds(reportFilters.datePreset);
          reportFilters.offset = 0;
          loadCurrentReport();
        }
      });
    }

    if (applyCustomBtn) {
      applyCustomBtn.addEventListener('click', function () {
        var fromVal = document.getElementById('lcoReportDateFrom').value;
        var toVal = document.getElementById('lcoReportDateTo').value;
        if (!fromVal || !toVal) {
          showToast('Please select both From and To dates.', 'error');
          return;
        }
        if (fromVal > toVal) {
          showToast('Invalid date range: From date must be before or on the To date.', 'error');
          showReportError('Invalid date range: From date must be before or on the To date.');
          return;
        }
        reportFilters.dateFrom = new Date(fromVal + 'T00:00:00').toISOString();
        reportFilters.dateTo = new Date(toVal + 'T23:59:59.999').toISOString();
        reportFilters.offset = 0;
        loadCurrentReport();
      });
    }

    // Refresh button
    var refreshBtn = document.getElementById('lcoReportRefreshBtn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () {
        loadCurrentReport();
      });
    }

    // Export CSV button
    var exportBtn = document.getElementById('lcoReportExportCsvBtn');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        exportReportCsv();
      });
    }

    // Pagination Controls
    var prevBtn = document.getElementById('lcoReportPrevBtn');
    var nextBtn = document.getElementById('lcoReportNextBtn');

    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        if (reportFilters.offset >= reportFilters.limit) {
          reportFilters.offset -= reportFilters.limit;
          loadCurrentReport();
        }
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        if (reportState.pagination.has_more) {
          reportFilters.offset += reportFilters.limit;
          loadCurrentReport();
        }
      });
    }

    // Populate technician filter dropdown
    populateReportTechnicianDropdown();

    // Initial toolbar state setup
    updateReportToolbarVisibility();
  }

  function updateReportDateBounds(preset) {
    var now = new Date();
    if (preset === 'all_time') {
      reportFilters.dateFrom = null;
      reportFilters.dateTo = null;
    } else if (preset === 'this_month') {
      var firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      reportFilters.dateFrom = firstDay.toISOString();
      reportFilters.dateTo = now.toISOString();
    } else if (preset === 'last_month') {
      var prevMonthFirst = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      var prevMonthLast = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      reportFilters.dateFrom = prevMonthFirst.toISOString();
      reportFilters.dateTo = prevMonthLast.toISOString();
    } else if (preset === 'last_3_months') {
      var threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, 1);
      reportFilters.dateFrom = threeMonthsAgo.toISOString();
      reportFilters.dateTo = now.toISOString();
    } else if (preset === 'this_year') {
      var yearFirst = new Date(now.getFullYear(), 0, 1);
      reportFilters.dateFrom = yearFirst.toISOString();
      reportFilters.dateTo = now.toISOString();
    }
  }

  function updateReportToolbarVisibility() {
    var gStatus = document.getElementById('groupReportStatus');
    var gBillStatus = document.getElementById('groupReportBillStatus');
    var gServiceType = document.getElementById('groupReportServiceType');
    var gPaymentMethod = document.getElementById('groupReportPaymentMethod');
    var gCategory = document.getElementById('groupReportCategory');
    var gPriority = document.getElementById('groupReportPriority');
    var gRequestStatus = document.getElementById('groupReportRequestStatus');
    var gTechnician = document.getElementById('groupReportTechnician');
    var gTechStatus = document.getElementById('groupReportTechStatus');
    var gInvitationStatus = document.getElementById('groupReportInvitationStatus');
    var gDatePreset = document.getElementById('lcoReportDatePresetWrap');
    var gCustomDates = document.getElementById('lcoReportCustomDatesWrap');

    // Hide all tab-specific filter groups by default
    if (gStatus) gStatus.style.display = 'none';
    if (gBillStatus) gBillStatus.style.display = 'none';
    if (gServiceType) gServiceType.style.display = 'none';
    if (gPaymentMethod) gPaymentMethod.style.display = 'none';
    if (gCategory) gCategory.style.display = 'none';
    if (gPriority) gPriority.style.display = 'none';
    if (gRequestStatus) gRequestStatus.style.display = 'none';
    if (gTechnician) gTechnician.style.display = 'none';
    if (gTechStatus) gTechStatus.style.display = 'none';
    if (gInvitationStatus) gInvitationStatus.style.display = 'none';

    // Enable date preset for date-supporting reports
    if (currentReportTab === 'technicians') {
      if (gDatePreset) gDatePreset.style.display = 'none';
      if (gCustomDates) gCustomDates.style.display = 'none';
      if (gTechStatus) gTechStatus.style.display = 'flex';
      if (gInvitationStatus) gInvitationStatus.style.display = 'flex';
    } else {
      if (gDatePreset) gDatePreset.style.display = 'flex';
      if (reportFilters.datePreset === 'custom' && gCustomDates) {
        gCustomDates.style.display = 'flex';
      }

      if (currentReportTab === 'customers') {
        if (gStatus) gStatus.style.display = 'flex';
        if (gServiceType) gServiceType.style.display = 'flex';
      } else if (currentReportTab === 'billing') {
        if (gBillStatus) gBillStatus.style.display = 'flex';
      } else if (currentReportTab === 'payments') {
        if (gPaymentMethod) gPaymentMethod.style.display = 'flex';
      } else if (currentReportTab === 'service_requests') {
        if (gCategory) gCategory.style.display = 'flex';
        if (gPriority) gPriority.style.display = 'flex';
        if (gRequestStatus) gRequestStatus.style.display = 'flex';
        if (gTechnician) gTechnician.style.display = 'flex';
      }
    }
  }

  async function populateReportTechnicianDropdown() {
    var techSel = document.getElementById('lcoReportTechnicianSelect');
    if (!techSel) return;

    try {
      var res = await sb.rpc('get_lco_technician_report', { p_limit: 100 });
      if (!res.error && res.data && res.data.data) {
        reportTechniciansList = res.data.data;
        reportTechDropdownLoaded = reportTechniciansList.length > 0;
        var html = '<option value="">All Technicians</option>';
        reportTechniciansList.forEach(function (tech) {
          html += '<option value="' + tech.id + '">' + esc(tech.full_name || 'Tech ' + tech.technician_id) + '</option>';
        });
        techSel.innerHTML = html;
      }
    } catch (e) {
      console.warn('Could not populate technician filter dropdown:', e);
    }
  }

  async function loadCurrentReport() {
    showReportLoading(true);
    hideReportError();

    try {
      if (currentReportTab === 'customers') {
        await loadCustomerReport();
      } else if (currentReportTab === 'billing') {
        await loadBillingReport();
      } else if (currentReportTab === 'payments') {
        await loadPaymentReport();
      } else if (currentReportTab === 'service_requests') {
        await loadServiceRequestReport();
      } else if (currentReportTab === 'technicians') {
        await loadTechnicianReport();
      }
    } catch (err) {
      console.error('Error loading report (' + currentReportTab + '):', err);
      showReportError(err.message || 'Failed to load report data. Please try again.');
    } finally {
      showReportLoading(false);
    }
  }

  // Loader 1: Customer Report
  async function loadCustomerReport() {
    var res = await sb.rpc('get_lco_customer_report', {
      p_date_from: reportFilters.dateFrom || null,
      p_date_to: reportFilters.dateTo || null,
      p_search: reportFilters.search || null,
      p_service_status: reportFilters.status || null,
      p_service_type: reportFilters.serviceType || null,
      p_limit: reportFilters.limit,
      p_offset: reportFilters.offset
    });

    if (res.error) throw res.error;

    var resultData = res.data || {};
    reportState.data = resultData.data || [];
    reportState.pagination = resultData.pagination || { total_records: 0, limit: 50, offset: 0, has_more: false };

    renderReportTable();
    renderReportPagination();
  }

  // Loader 2: Billing Report
  async function loadBillingReport() {
    var res = await sb.rpc('get_lco_billing_report', {
      p_date_from: reportFilters.dateFrom || null,
      p_date_to: reportFilters.dateTo || null,
      p_search: reportFilters.search || null,
      p_status: reportFilters.billStatus || null,
      p_limit: reportFilters.limit,
      p_offset: reportFilters.offset
    });

    if (res.error) throw res.error;

    var resultData = res.data || {};
    reportState.data = resultData.data || [];
    reportState.pagination = resultData.pagination || { total_records: 0, limit: 50, offset: 0, has_more: false };

    renderReportTable();
    renderReportPagination();
  }

  // Loader 3: Payment Report
  async function loadPaymentReport() {
    var res = await sb.rpc('get_lco_payment_report', {
      p_date_from: reportFilters.dateFrom || null,
      p_date_to: reportFilters.dateTo || null,
      p_search: reportFilters.search || null,
      p_payment_method: reportFilters.paymentMethod || null,
      p_limit: reportFilters.limit,
      p_offset: reportFilters.offset
    });

    if (res.error) throw res.error;

    var resultData = res.data || {};
    reportState.data = resultData.data || [];
    reportState.pagination = resultData.pagination || { total_records: 0, limit: 50, offset: 0, has_more: false };

    renderReportTable();
    renderReportPagination();
  }

  // Loader 4: Service Request Report
  async function loadServiceRequestReport() {
    var res = await sb.rpc('get_lco_service_request_report', {
      p_date_from: reportFilters.dateFrom || null,
      p_date_to: reportFilters.dateTo || null,
      p_search: reportFilters.search || null,
      p_status: reportFilters.requestStatus || null,
      p_category: reportFilters.category || null,
      p_priority: reportFilters.priority || null,
      p_technician_id: reportFilters.technicianId || null,
      p_limit: reportFilters.limit,
      p_offset: reportFilters.offset
    });

    if (res.error) throw res.error;

    var resultData = res.data || {};
    reportState.data = resultData.data || [];
    reportState.pagination = resultData.pagination || { total_records: 0, limit: 50, offset: 0, has_more: false };

    renderReportTable();
    renderReportPagination();
  }

  // Loader 5: Technician Report
  async function loadTechnicianReport() {
    var res = await sb.rpc('get_lco_technician_report', {
      p_search: reportFilters.search || null,
      p_status: reportFilters.techStatus || null,
      p_invitation_status: reportFilters.invitationStatus || null,
      p_limit: reportFilters.limit,
      p_offset: reportFilters.offset
    });

    if (res.error) throw res.error;

    var resultData = res.data || {};
    reportState.data = resultData.data || [];
    reportState.pagination = resultData.pagination || { total_records: 0, limit: 50, offset: 0, has_more: false };

    renderReportTable();
    renderReportPagination();
  }

  // Render Table Headers & Data Rows
  function renderReportTable() {
    var headerEl = document.getElementById('lcoReportTableHeader');
    var bodyEl = document.getElementById('lcoReportTableBody');
    var tableWrapEl = document.getElementById('lcoReportTableWrap');
    var emptyEl = document.getElementById('lcoReportEmptyState');

    if (!headerEl || !bodyEl) return;

    if (!reportState.data || reportState.data.length === 0) {
      if (tableWrapEl) tableWrapEl.style.display = 'none';
      if (emptyEl) emptyEl.style.display = 'block';
      return;
    }

    if (tableWrapEl) tableWrapEl.style.display = 'block';
    if (emptyEl) emptyEl.style.display = 'none';

    var headerHtml = '';
    var bodyHtml = '';

    if (currentReportTab === 'customers') {
      headerHtml = '<tr>' +
        '<th>Customer ID</th>' +
        '<th>Customer Name</th>' +
        '<th>Phone</th>' +
        '<th>Email</th>' +
        '<th>Service Type</th>' +
        '<th>Service Status</th>' +
        '<th>Active Plan</th>' +
        '<th>Connection Date</th>' +
        '<th>Sub Status</th>' +
        '</tr>';

      reportState.data.forEach(function (c) {
        var subStatus = c.active_subscription ? c.active_subscription.status : 'NO_SUBSCRIPTION';
        var planName = c.plan_name || (c.active_subscription && c.active_subscription.plan_details ? c.active_subscription.plan_details.name : '—');
        
        bodyHtml += '<tr>' +
          '<td><strong style="font-family:\'IBM Plex Mono\', monospace;">' + esc(c.customer_id || '—') + '</strong></td>' +
          '<td>' + esc(c.full_name || '—') + '</td>' +
          '<td>' + esc(c.phone || '—') + '</td>' +
          '<td>' + esc(c.email || '—') + '</td>' +
          '<td>' + esc(c.service_type || '—') + '</td>' +
          '<td>' + renderStatusBadge(c.service_status) + '</td>' +
          '<td>' + esc(planName) + '</td>' +
          '<td>' + formatDate(c.connection_date) + '</td>' +
          '<td>' + renderStatusBadge(subStatus) + '</td>' +
          '</tr>';
      });

    } else if (currentReportTab === 'billing') {
      headerHtml = '<tr>' +
        '<th>Bill Number</th>' +
        '<th>Customer</th>' +
        '<th>Plan</th>' +
        '<th>Amount</th>' +
        '<th>Paid Amount</th>' +
        '<th>Outstanding</th>' +
        '<th>Due Date</th>' +
        '<th>Status</th>' +
        '<th>Billing Period</th>' +
        '</tr>';

      reportState.data.forEach(function (b) {
        var custText = esc(b.customer_name || '—') + '<br><small style="color:var(--slate); font-family:\'IBM Plex Mono\', monospace;">' + esc(b.customer_custom_id || '') + '</small>';
        var periodText = formatDate(b.billing_period_start) + ' to ' + formatDate(b.billing_period_end);

        bodyHtml += '<tr>' +
          '<td><strong style="font-family:\'IBM Plex Mono\', monospace;">' + esc(b.bill_number || '—') + '</strong></td>' +
          '<td>' + custText + '</td>' +
          '<td>' + esc(b.plan_name || '—') + '</td>' +
          '<td><strong>₹' + (b.amount || 0).toLocaleString('en-IN') + '</strong></td>' +
          '<td style="color:#059669;">₹' + (b.paid_amount || 0).toLocaleString('en-IN') + '</td>' +
          '<td style="color:' + (b.outstanding_balance > 0 ? '#DC2626' : 'var(--slate)') + ';">₹' + (b.outstanding_balance || 0).toLocaleString('en-IN') + '</td>' +
          '<td>' + formatDate(b.due_date) + '</td>' +
          '<td>' + renderStatusBadge(b.status) + '</td>' +
          '<td><small style="color:var(--slate);">' + periodText + '</small></td>' +
          '</tr>';
      });

    } else if (currentReportTab === 'payments') {
      headerHtml = '<tr>' +
        '<th>Payment Number</th>' +
        '<th>Customer</th>' +
        '<th>Bill Number</th>' +
        '<th>Amount</th>' +
        '<th>Method</th>' +
        '<th>Payment Date</th>' +
        '<th>Transaction Ref</th>' +
        '</tr>';

      reportState.data.forEach(function (p) {
        var custText = esc(p.customer_name || '—') + '<br><small style="color:var(--slate); font-family:\'IBM Plex Mono\', monospace;">' + esc(p.customer_custom_id || '') + '</small>';

        bodyHtml += '<tr>' +
          '<td><strong style="font-family:\'IBM Plex Mono\', monospace;">' + esc(p.payment_number || '—') + '</strong></td>' +
          '<td>' + custText + '</td>' +
          '<td><span style="font-family:\'IBM Plex Mono\', monospace;">' + esc(p.bill_number || '—') + '</span></td>' +
          '<td><strong style="color:#059669;">₹' + (p.amount || 0).toLocaleString('en-IN') + '</strong></td>' +
          '<td>' + renderStatusBadge(p.payment_method) + '</td>' +
          '<td>' + formatDateFull(p.payment_date) + '</td>' +
          '<td><small style="font-family:\'IBM Plex Mono\', monospace; color:var(--slate);">' + esc(p.transaction_reference || '—') + '</small></td>' +
          '</tr>';
      });

    } else if (currentReportTab === 'service_requests') {
      headerHtml = '<tr>' +
        '<th>Request ID</th>' +
        '<th>Customer</th>' +
        '<th>Category</th>' +
        '<th>Subject</th>' +
        '<th>Priority</th>' +
        '<th>Status</th>' +
        '<th>Assigned Tech</th>' +
        '<th>Created At</th>' +
        '<th>Resolved At</th>' +
        '</tr>';

      reportState.data.forEach(function (sr) {
        var custText = esc(sr.customer_name || '—') + '<br><small style="color:var(--slate); font-family:\'IBM Plex Mono\', monospace;">' + esc(sr.customer_custom_id || '') + '</small>';
        var techText = sr.assigned_technician_name ? esc(sr.assigned_technician_name) : '<span style="color:var(--slate); font-style:italic;">Unassigned</span>';

        bodyHtml += '<tr>' +
          '<td><strong style="font-family:\'IBM Plex Mono\', monospace;">' + esc(sr.request_id || '—') + '</strong></td>' +
          '<td>' + custText + '</td>' +
          '<td>' + esc(formatCategoryName(sr.category)) + '</td>' +
          '<td><strong>' + esc(sr.subject || '—') + '</strong></td>' +
          '<td>' + renderStatusBadge(sr.priority) + '</td>' +
          '<td>' + renderStatusBadge(sr.status) + '</td>' +
          '<td>' + techText + '</td>' +
          '<td><small>' + formatDate(sr.created_at) + '</small></td>' +
          '<td><small>' + (sr.resolved_at ? formatDate(sr.resolved_at) : '—') + '</small></td>' +
          '</tr>';
      });

    } else if (currentReportTab === 'technicians') {
      headerHtml = '<tr>' +
        '<th>Tech ID</th>' +
        '<th>Technician Name</th>' +
        '<th>Phone</th>' +
        '<th>Email</th>' +
        '<th>Status</th>' +
        '<th>Invitation</th>' +
        '<th>Assigned</th>' +
        '<th>In Progress</th>' +
        '<th>Resolved</th>' +
        '</tr>';

      reportState.data.forEach(function (t) {
        bodyHtml += '<tr>' +
          '<td><strong style="font-family:\'IBM Plex Mono\', monospace;">' + esc(t.technician_id || '—') + '</strong></td>' +
          '<td><strong>' + esc(t.full_name || '—') + '</strong></td>' +
          '<td>' + esc(t.phone || '—') + '</td>' +
          '<td>' + esc(t.email || '—') + '</td>' +
          '<td>' + renderStatusBadge(t.status) + '</td>' +
          '<td>' + renderStatusBadge(t.invitation_status) + '</td>' +
          '<td><span class="lco-badge secondary">' + (t.assigned_request_count || 0) + '</span></td>' +
          '<td><span class="lco-badge warning">' + (t.in_progress_request_count || 0) + '</span></td>' +
          '<td><span class="lco-badge success">' + (t.resolved_request_count || 0) + '</span></td>' +
          '</tr>';
      });
    }

    headerEl.innerHTML = headerHtml;
    bodyEl.innerHTML = bodyHtml;
  }

  function formatCategoryName(cat) {
    if (!cat) return '—';
    return cat.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, function (l) { return l.toUpperCase(); });
  }

  function renderReportPagination() {
    var infoEl = document.getElementById('lcoReportPaginationInfo');
    var prevBtn = document.getElementById('lcoReportPrevBtn');
    var nextBtn = document.getElementById('lcoReportNextBtn');
    var pageNumEl = document.getElementById('lcoReportPageNum');

    var pag = reportState.pagination;
    var total = pag.total_records || 0;
    var offset = pag.offset || 0;
    var limit = pag.limit || 50;

    var startNum = total === 0 ? 0 : offset + 1;
    var endNum = Math.min(offset + limit, total);
    var currentPage = Math.floor(offset / limit) + 1;

    if (infoEl) infoEl.textContent = 'Showing ' + startNum + ' - ' + endNum + ' of ' + total + ' records';
    if (pageNumEl) pageNumEl.textContent = 'Page ' + currentPage;

    if (prevBtn) prevBtn.disabled = offset === 0;
    if (nextBtn) nextBtn.disabled = !pag.has_more;
  }

  function showReportLoading(show) {
    var loadingEl = document.getElementById('lcoReportLoading');
    var tableWrapEl = document.getElementById('lcoReportTableWrap');
    var emptyEl = document.getElementById('lcoReportEmptyState');

    if (loadingEl) loadingEl.style.display = show ? 'block' : 'none';
    if (show) {
      if (tableWrapEl) tableWrapEl.style.display = 'none';
      if (emptyEl) emptyEl.style.display = 'none';
    }
  }

  function showReportError(msg) {
    var errorEl = document.getElementById('lcoReportError');
    var errorMsgEl = document.getElementById('lcoReportErrorMessage');
    if (errorMsgEl) errorMsgEl.textContent = msg;
    if (errorEl) errorEl.style.display = 'block';
  }

  function hideReportError() {
    var errorEl = document.getElementById('lcoReportError');
    if (errorEl) errorEl.style.display = 'none';
  }

  // Client-Side CSV Export Function
  async function exportReportCsv() {
    var exportBtn = document.getElementById('lcoReportExportCsvBtn');
    var originalBtnText = exportBtn ? exportBtn.innerHTML : '📥 Export CSV';

    try {
      if (exportBtn) {
        exportBtn.disabled = true;
        exportBtn.innerHTML = '⏳ Exporting CSV...';
      }

      // Fetch all matching records for the current filtered dataset
      var allRecords = [];
      var fetchOffset = 0;
      var fetchLimit = 500;
      var hasMoreToFetch = true;

      while (hasMoreToFetch) {
        var rpcName = '';
        var rpcParams = {};

        if (currentReportTab === 'customers') {
          rpcName = 'get_lco_customer_report';
          rpcParams = {
            p_date_from: reportFilters.dateFrom || null,
            p_date_to: reportFilters.dateTo || null,
            p_search: reportFilters.search || null,
            p_service_status: reportFilters.status || null,
            p_service_type: reportFilters.serviceType || null,
            p_limit: fetchLimit,
            p_offset: fetchOffset
          };
        } else if (currentReportTab === 'billing') {
          rpcName = 'get_lco_billing_report';
          rpcParams = {
            p_date_from: reportFilters.dateFrom || null,
            p_date_to: reportFilters.dateTo || null,
            p_search: reportFilters.search || null,
            p_status: reportFilters.billStatus || null,
            p_limit: fetchLimit,
            p_offset: fetchOffset
          };
        } else if (currentReportTab === 'payments') {
          rpcName = 'get_lco_payment_report';
          rpcParams = {
            p_date_from: reportFilters.dateFrom || null,
            p_date_to: reportFilters.dateTo || null,
            p_search: reportFilters.search || null,
            p_payment_method: reportFilters.paymentMethod || null,
            p_limit: fetchLimit,
            p_offset: fetchOffset
          };
        } else if (currentReportTab === 'service_requests') {
          rpcName = 'get_lco_service_request_report';
          rpcParams = {
            p_date_from: reportFilters.dateFrom || null,
            p_date_to: reportFilters.dateTo || null,
            p_search: reportFilters.search || null,
            p_status: reportFilters.requestStatus || null,
            p_category: reportFilters.category || null,
            p_priority: reportFilters.priority || null,
            p_technician_id: reportFilters.technicianId || null,
            p_limit: fetchLimit,
            p_offset: fetchOffset
          };
        } else if (currentReportTab === 'technicians') {
          rpcName = 'get_lco_technician_report';
          rpcParams = {
            p_search: reportFilters.search || null,
            p_status: reportFilters.techStatus || null,
            p_invitation_status: reportFilters.invitationStatus || null,
            p_limit: fetchLimit,
            p_offset: fetchOffset
          };
        }

        var res = await sb.rpc(rpcName, rpcParams);
        if (res.error) throw res.error;

        var batchData = (res.data && res.data.data) ? res.data.data : [];
        var batchPag = (res.data && res.data.pagination) ? res.data.pagination : { has_more: false };

        allRecords = allRecords.concat(batchData);

        if (!batchPag.has_more || batchData.length === 0) {
          hasMoreToFetch = false;
        } else {
          fetchOffset += fetchLimit;
        }
      }

      if (allRecords.length === 0) {
        showToast('No records available to export for the current filters.', 'warning');
        return;
      }

      // Convert records to CSV text
      var csvRows = [];
      var headers = [];
      var filename = currentReportTab + '-report.csv';

      if (currentReportTab === 'customers') {
        headers = ['Customer ID', 'Full Name', 'Phone', 'Email', 'Service Type', 'Service Status', 'Plan Name', 'Connection Date', 'Subscription Status'];
        csvRows.push(headers.map(escapeCsvCell).join(','));

        allRecords.forEach(function (c) {
          var subStatus = c.active_subscription ? c.active_subscription.status : 'NO_SUBSCRIPTION';
          var planName = c.plan_name || (c.active_subscription && c.active_subscription.plan_details ? c.active_subscription.plan_details.name : '');
          csvRows.push([
            c.customer_id || '',
            c.full_name || '',
            c.phone || '',
            c.email || '',
            c.service_type || '',
            c.service_status || '',
            planName,
            c.connection_date || '',
            subStatus
          ].map(escapeCsvCell).join(','));
        });

      } else if (currentReportTab === 'billing') {
        headers = ['Bill Number', 'Customer ID', 'Customer Name', 'Plan Name', 'Amount', 'Paid Amount', 'Outstanding Balance', 'Due Date', 'Status', 'Period Start', 'Period End'];
        csvRows.push(headers.map(escapeCsvCell).join(','));

        allRecords.forEach(function (b) {
          csvRows.push([
            b.bill_number || '',
            b.customer_custom_id || '',
            b.customer_name || '',
            b.plan_name || '',
            b.amount || 0,
            b.paid_amount || 0,
            b.outstanding_balance || 0,
            b.due_date || '',
            b.status || '',
            b.billing_period_start || '',
            b.billing_period_end || ''
          ].map(escapeCsvCell).join(','));
        });

      } else if (currentReportTab === 'payments') {
        headers = ['Payment Number', 'Customer ID', 'Customer Name', 'Bill Number', 'Amount', 'Payment Method', 'Payment Date', 'Transaction Reference'];
        csvRows.push(headers.map(escapeCsvCell).join(','));

        allRecords.forEach(function (p) {
          csvRows.push([
            p.payment_number || '',
            p.customer_custom_id || '',
            p.customer_name || '',
            p.bill_number || '',
            p.amount || 0,
            p.payment_method || '',
            p.payment_date || '',
            p.transaction_reference || ''
          ].map(escapeCsvCell).join(','));
        });

      } else if (currentReportTab === 'service_requests') {
        headers = ['Request ID', 'Customer ID', 'Customer Name', 'Category', 'Subject', 'Priority', 'Status', 'Assigned Technician', 'Created At', 'Resolved At'];
        csvRows.push(headers.map(escapeCsvCell).join(','));

        allRecords.forEach(function (sr) {
          csvRows.push([
            sr.request_id || '',
            sr.customer_custom_id || '',
            sr.customer_name || '',
            sr.category || '',
            sr.subject || '',
            sr.priority || '',
            sr.status || '',
            sr.assigned_technician_name || '',
            sr.created_at || '',
            sr.resolved_at || ''
          ].map(escapeCsvCell).join(','));
        });

      } else if (currentReportTab === 'technicians') {
        headers = ['Technician ID', 'Full Name', 'Phone', 'Email', 'Status', 'Invitation Status', 'Assigned Requests', 'In Progress Requests', 'Resolved Requests'];
        csvRows.push(headers.map(escapeCsvCell).join(','));

        allRecords.forEach(function (t) {
          csvRows.push([
            t.technician_id || '',
            t.full_name || '',
            t.phone || '',
            t.email || '',
            t.status || '',
            t.invitation_status || '',
            t.assigned_request_count || 0,
            t.in_progress_request_count || 0,
            t.resolved_request_count || 0
          ].map(escapeCsvCell).join(','));
        });
      }

      var csvContent = csvRows.join('\r\n');
      var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      showToast('Successfully exported ' + allRecords.length + ' records to ' + filename, 'success');

    } catch (err) {
      console.error('CSV Export Error:', err);
      showToast('Failed to export CSV: ' + (err.message || 'Unknown error'), 'error');
    } finally {
      if (exportBtn) {
        exportBtn.disabled = false;
        exportBtn.innerHTML = originalBtnText;
      }
    }
  }

  function escapeCsvCell(cell) {
    if (cell === null || cell === undefined) return '""';
    var str = String(cell);
    if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return '"' + str + '"';
  }


  /* ══════════════════════════════════════════════
     BOOTSTRAP
     ══════════════════════════════════════════════ */

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAuth);
  } else {
    initAuth();
  }

})();

/* ══════════════════════════════════════════════
   MOBILE TABLE LABELS (develop1 fix)
   The responsive CSS turns tables into cards on
   small screens and labels each cell via
   td::before { content: attr(data-label) } — but
   most renderers build <td>s without data-label.
   This stamper copies each table's header text
   onto its cells (by column, colspan-aware) after
   every render, observed via MutationObserver.
   ══════════════════════════════════════════════ */
(function () {
  function stampDataLabels(root) {
    (root || document).querySelectorAll('table').forEach(function (tbl) {
      var heads = Array.prototype.map.call(
        tbl.querySelectorAll('thead th'),
        function (th) { return th.textContent.trim(); }
      );
      if (!heads.length) return;
      tbl.querySelectorAll('tbody tr').forEach(function (tr) {
        var col = 0;
        Array.prototype.forEach.call(tr.children, function (td) {
          var span = td.colSpan || 1;
          if (td.tagName === 'TD' && span === 1 && !td.hasAttribute('data-label') && heads[col]) {
            td.setAttribute('data-label', heads[col]);
          }
          col += span;
        });
      });
    });
  }
  function init() {
    stampDataLabels(document);
    if (window.MutationObserver && document.body) {
      new MutationObserver(function () { stampDataLabels(document); })
        .observe(document.body, { childList: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else { init(); }
})();
