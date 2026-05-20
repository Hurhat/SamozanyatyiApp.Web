// ============================================
// ПРИЛОЖЕНИЕ ДЛЯ САМОЗАНЯТЫХ
// Хранение данных в LocalStorage
// ============================================

// --- МОДЕЛИ ДАННЫХ ---
class User {
    constructor(id, fullName, phone, email, passwordHash, region) {
        this.id = id;
        this.fullName = fullName;
        this.phone = phone;
        this.email = email;
        this.passwordHash = passwordHash;
        this.region = region;
        this.taxRateIndividual = 4.00;
        this.taxRateCompany = 6.00;
        this.createdAt = new Date().toISOString();
    }
}

class Income {
    constructor(id, userId, amount, sourceType, sourceName, serviceName, incomeDate, isCash) {
        this.id = id;
        this.userId = userId;
        this.amount = amount;
        this.sourceType = sourceType;
        this.sourceName = sourceName;
        this.serviceName = serviceName;
        this.incomeDate = incomeDate;
        this.isCash = isCash;
        this.isConfirmed = true;
        this.createdAt = new Date().toISOString();
    }
}

class TaxPayment {
    constructor(id, userId, paymentMonth, totalIncome, incomeFromIndividuals, incomeFromCompanies, taxAmount) {
        this.id = id;
        this.userId = userId;
        this.paymentMonth = paymentMonth;
        this.totalIncome = totalIncome;
        this.incomeFromIndividuals = incomeFromIndividuals;
        this.incomeFromCompanies = incomeFromCompanies;
        this.taxAmount = taxAmount;
        this.taxPaid = 0;
        this.paymentStatus = 0;
        this.createdAt = new Date().toISOString();
    }
}

class TaxDeduction {
    constructor(userId) {
        this.userId = userId;
        this.totalDeductionLimit = 10000;
        this.usedDeduction = 0;
        this.createdAt = new Date().toISOString();
    }
    
    get remainingDeduction() {
        return this.totalDeductionLimit - this.usedDeduction;
    }
}

// --- ХЕШИРОВАНИЕ ПАРОЛЯ ---
async function hashPassword(password) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return btoa(String.fromCharCode(...new Uint8Array(hash)));
}

// --- СЕРВИС ДАННЫХ (LocalStorage) ---
class DataService {
    constructor() {
        this.loadData();
    }
    
    loadData() {
        // Инициализация хранилищ
        this.users = JSON.parse(localStorage.getItem('users')) || [];
        this.incomes = JSON.parse(localStorage.getItem('incomes')) || [];
        this.taxPayments = JSON.parse(localStorage.getItem('taxPayments')) || [];
        this.taxDeductions = JSON.parse(localStorage.getItem('taxDeductions')) || [];
        
        // Счетчики ID
        this.nextUserId = this.users.length > 0 ? Math.max(...this.users.map(u => u.id)) + 1 : 1;
        this.nextIncomeId = this.incomes.length > 0 ? Math.max(...this.incomes.map(i => i.id)) + 1 : 1;
        this.nextTaxPaymentId = this.taxPayments.length > 0 ? Math.max(...this.taxPayments.map(t => t.id)) + 1 : 1;
    }
    
    saveData() {
        localStorage.setItem('users', JSON.stringify(this.users));
        localStorage.setItem('incomes', JSON.stringify(this.incomes));
        localStorage.setItem('taxPayments', JSON.stringify(this.taxPayments));
        localStorage.setItem('taxDeductions', JSON.stringify(this.taxDeductions));
    }
    
    // ПОЛЬЗОВАТЕЛИ
    createUser(fullName, phone, email, passwordHash, region) {
        const user = new User(this.nextUserId++, fullName, phone, email, passwordHash, region);
        this.users.push(user);
        
        // Создание налогового вычета
        const deduction = new TaxDeduction(user.id);
        this.taxDeductions.push(deduction);
        
        this.saveData();
        return user;
    }
    
    getUserByEmail(email) {
        return this.users.find(u => u.email === email);
    }
    
    getUserById(id) {
        return this.users.find(u => u.id === id);
    }
    
    updateUser(user) {
        const index = this.users.findIndex(u => u.id === user.id);
        if (index !== -1) {
            this.users[index] = user;
            this.saveData();
        }
    }
    
    // ДОХОДЫ
    addIncome(userId, amount, sourceType, sourceName, serviceName, incomeDate, isCash) {
        const income = new Income(
            this.nextIncomeId++, userId, amount, sourceType, sourceName, 
            serviceName, incomeDate, isCash
        );
        this.incomes.push(income);
        
        // Пересчет налога за месяц
        const date = new Date(incomeDate);
        this.calculateTaxForMonth(userId, date.getFullYear(), date.getMonth() + 1);
        
        this.saveData();
        return income;
    }
    
    getIncomesByUser(userId) {
        return this.incomes.filter(i => i.userId === userId).sort((a, b) => 
            new Date(b.incomeDate) - new Date(a.incomeDate)
        );
    }
    
    getIncomesByMonth(userId, year, month) {
        return this.incomes.filter(i => 
            i.userId === userId && 
            new Date(i.incomeDate).getFullYear() === year &&
            new Date(i.incomeDate).getMonth() + 1 === month &&
            i.isConfirmed
        );
    }
    
    // НАЛОГИ
    calculateTaxForMonth(userId, year, month) {
        const user = this.getUserById(userId);
        if (!user) return;
        
        const monthlyIncomes = this.getIncomesByMonth(userId, year, month);
        
        const incomeFromIndividuals = monthlyIncomes
            .filter(i => i.sourceType === 1)
            .reduce((sum, i) => sum + i.amount, 0);
        
        const incomeFromCompanies = monthlyIncomes
            .filter(i => i.sourceType === 2)
            .reduce((sum, i) => sum + i.amount, 0);
        
        const totalIncome = incomeFromIndividuals + incomeFromCompanies;
        const taxAmount = (incomeFromIndividuals * user.taxRateIndividual / 100) + 
                         (incomeFromCompanies * user.taxRateCompany / 100);
        
        const paymentMonth = new Date(year, month - 1, 1).toISOString();
        const existingIndex = this.taxPayments.findIndex(t => 
            t.userId === userId && t.paymentMonth === paymentMonth
        );
        
        if (existingIndex !== -1) {
            this.taxPayments[existingIndex].totalIncome = totalIncome;
            this.taxPayments[existingIndex].incomeFromIndividuals = incomeFromIndividuals;
            this.taxPayments[existingIndex].incomeFromCompanies = incomeFromCompanies;
            this.taxPayments[existingIndex].taxAmount = taxAmount;
        } else {
            const taxPayment = new TaxPayment(
                this.nextTaxPaymentId++, userId, paymentMonth, totalIncome,
                incomeFromIndividuals, incomeFromCompanies, taxAmount
            );
            this.taxPayments.push(taxPayment);
        }
        
        this.saveData();
    }
    
    getTaxPayments(userId) {
        return this.taxPayments.filter(t => t.userId === userId)
            .sort((a, b) => new Date(b.paymentMonth) - new Date(a.paymentMonth));
    }
    
    getCurrentMonthTax(userId) {
        const now = new Date();
        const paymentMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        return this.taxPayments.find(t => t.userId === userId && t.paymentMonth === paymentMonth);
    }
    
    getUnpaidTaxTotal(userId) {
        return this.taxPayments
            .filter(t => t.userId === userId && t.paymentStatus < 2)
            .reduce((sum, t) => sum + (t.taxAmount - t.taxPaid), 0);
    }
    
    getTaxDeduction(userId) {
        return this.taxDeductions.find(d => d.userId === userId);
    }
    
    // СТАТИСТИКА
    getDashboardData(userId) {
        const user = this.getUserById(userId);
        if (!user) return null;
        
        const now = new Date();
        const monthlyIncomes = this.getIncomesByMonth(userId, now.getFullYear(), now.getMonth() + 1);
        
        const monthlyIncome = monthlyIncomes.reduce((sum, i) => sum + i.amount, 0);
        const incomeFromIndividuals = monthlyIncomes.filter(i => i.sourceType === 1).reduce((sum, i) => sum + i.amount, 0);
        const incomeFromCompanies = monthlyIncomes.filter(i => i.sourceType === 2).reduce((sum, i) => sum + i.amount, 0);
        const currentTax = (incomeFromIndividuals * user.taxRateIndividual / 100) + (incomeFromCompanies * user.taxRateCompany / 100);
        const unpaidTax = this.getUnpaidTaxTotal(userId);
        
        // Дней до платежа (25 число следующего месяца)
        const paymentDate = new Date(now.getFullYear(), now.getMonth(), 25);
        paymentDate.setMonth(paymentDate.getMonth() + 1);
        const daysUntilPayment = Math.ceil((paymentDate - now) / (1000 * 60 * 60 * 24));
        
        const deduction = this.getTaxDeduction(userId);
        const remainingDeduction = deduction ? deduction.remainingDeduction : 0;
        
        // Годовой лимит
        const yearIncomes = this.incomes.filter(i => 
            i.userId === userId && new Date(i.incomeDate).getFullYear() === now.getFullYear()
        );
        const yearTotal = yearIncomes.reduce((sum, i) => sum + i.amount, 0);
        const annualLimit = 2400000;
        const limitPercentage = (yearTotal / annualLimit) * 100;
        
        return {
            fullName: user.fullName,
            monthlyIncome,
            incomeFromIndividuals,
            incomeFromCompanies,
            currentTax,
            unpaidTax,
            daysUntilPayment: daysUntilPayment < 0 ? 0 : daysUntilPayment,
            remainingDeduction,
            yearTotalIncome: yearTotal,
            annualLimit,
            limitPercentage
        };
    }
}

// --- ПРИЛОЖЕНИЕ ---
let dataService = null;
let currentUserId = null;

// Инициализация
function init() {
    dataService = new DataService();
    
    // Проверка, есть ли пользователи
    if (dataService.users.length === 0) {
        // Создаем тестового пользователя для демонстрации
        createTestUser();
    }
    
    setupEventListeners();
}

async function createTestUser() {
    const hashedPassword = await hashPassword('123456');
    dataService.createUser('Иван Петров', '+7 999 123 45 67', 'ivan@mail.ru', hashedPassword, 'Москва');
}

// Настройка обработчиков событий
function setupEventListeners() {
    // Вкладки
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.dataset.tab;
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(`${tab}Form`).classList.add('active');
        });
    });
    
    // Вход
    document.getElementById('btnLogin').addEventListener('click', handleLogin);
    document.getElementById('btnRegister').addEventListener('click', handleRegister);
    document.getElementById('btnLogout').addEventListener('click', handleLogout);
    
    // Модальные окна
    document.getElementById('btnAddIncome').addEventListener('click', () => openModal('incomeModal'));
    document.getElementById('btnSettings').addEventListener('click', () => openSettingsModal());
    document.getElementById('btnViewIncomes').addEventListener('click', showIncomesHistory);
    document.getElementById('btnViewTaxes').addEventListener('click', showTaxesHistory);
    document.getElementById('btnInfo').addEventListener('click', showInfo);
    
    document.getElementById('btnSaveIncome').addEventListener('click', handleAddIncome);
    document.getElementById('btnSaveSettings').addEventListener('click', handleSaveSettings);
    
    // Закрытие модальных окон
    document.querySelectorAll('.modal .close').forEach(close => {
        close.addEventListener('click', () => {
            close.closest('.modal').style.display = 'none';
        });
    });
    
    document.getElementById('btnCancelIncome').addEventListener('click', () => {
        document.getElementById('incomeModal').style.display = 'none';
    });
    
    document.getElementById('btnCancelSettings').addEventListener('click', () => {
        document.getElementById('settingsModal').style.display = 'none';
    });
    
    // Закрытие по клику вне модального окна
    window.addEventListener('click', (e) => {
        if (e.target.classList.contains('modal')) {
            e.target.style.display = 'none';
        }
    });
    
    // Установка сегодняшней даты в форму добавления дохода
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('incomeDate').value = today;
}

// ВХОД
async function handleLogin() {
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const errorEl = document.getElementById('loginError');
    
    if (!email || !password) {
        errorEl.textContent = 'Введите email и пароль';
        return;
    }
    
    const user = dataService.getUserByEmail(email);
    
    if (!user) {
        errorEl.textContent = 'Пользователь не найден';
        return;
    }
    
    const hashedInput = await hashPassword(password);
    
    if (user.passwordHash !== hashedInput) {
        errorEl.textContent = 'Неверный пароль';
        return;
    }
    
    currentUserId = user.id;
    showDashboard();
}

// РЕГИСТРАЦИЯ
async function handleRegister() {
    const fullName = document.getElementById('regFullName').value.trim();
    const phone = document.getElementById('regPhone').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const region = document.getElementById('regRegion').value;
    const password = document.getElementById('regPassword').value;
    const confirmPassword = document.getElementById('regConfirmPassword').value;
    const errorEl = document.getElementById('registerError');
    
    if (!fullName || !phone || !email || !password) {
        errorEl.textContent = 'Заполните все поля';
        return;
    }
    
    if (password !== confirmPassword) {
        errorEl.textContent = 'Пароли не совпадают';
        return;
    }
    
    if (dataService.getUserByEmail(email)) {
        errorEl.textContent = 'Пользователь с таким Email уже существует';
        return;
    }
    
    const hashedPassword = await hashPassword(password);
    const user = dataService.createUser(fullName, phone, email, hashedPassword, region);
    
    alert('Регистрация успешна! Теперь войдите.');
    
    // Очистка формы
    document.getElementById('regFullName').value = '';
    document.getElementById('regPhone').value = '';
    document.getElementById('regEmail').value = '';
    document.getElementById('regPassword').value = '';
    document.getElementById('regConfirmPassword').value = '';
    
    // Переключение на вкладку входа
    document.querySelector('.tab-btn[data-tab="login"]').click();
}

// ВЫХОД
function handleLogout() {
    currentUserId = null;
    document.getElementById('dashboardContainer').style.display = 'none';
    document.getElementById('authContainer').style.display = 'block';
}

// ПОКАЗ ГЛАВНОГО ЭКРАНА
function showDashboard() {
    const dashboard = dataService.getDashboardData(currentUserId);
    if (!dashboard) return;
    
    document.getElementById('authContainer').style.display = 'none';
    document.getElementById('dashboardContainer').style.display = 'block';
    
    document.getElementById('userName').textContent = dashboard.fullName;
    document.getElementById('monthlyIncome').textContent = `${dashboard.monthlyIncome.toLocaleString()} ₽`;
    document.getElementById('incomeFromIndividuals').textContent = `${dashboard.incomeFromIndividuals.toLocaleString()} ₽`;
    document.getElementById('incomeFromCompanies').textContent = `${dashboard.incomeFromCompanies.toLocaleString()} ₽`;
    document.getElementById('taxAmount').textContent = `${dashboard.currentTax.toLocaleString()} ₽`;
    document.getElementById('unpaidTax').textContent = `${dashboard.unpaidTax.toLocaleString()} ₽`;
    document.getElementById('daysUntilPayment').textContent = `${dashboard.daysUntilPayment} дней`;
    document.getElementById('remainingDeduction').textContent = `${dashboard.remainingDeduction.toLocaleString()} ₽`;
    
    // Лимит
    const percentage = Math.min(dashboard.limitPercentage, 100);
    document.getElementById('progressFill').style.width = `${percentage}%`;
    document.getElementById('limitInfo').textContent = `${dashboard.yearTotalIncome.toLocaleString()} ₽ (${percentage.toFixed(1)}%)`;
    
    const limitWarning = document.getElementById('limitWarning');
    if (percentage >= 100) {
        limitWarning.textContent = '⚠ ПРЕВЫШЕНИЕ ЛИМИТА!';
        limitWarning.style.color = 'red';
        document.getElementById('progressFill').style.background = '#e74c3c';
    } else if (percentage >= 80) {
        limitWarning.textContent = `⚠ Осталось менее 20% лимита. Остаток: ${(dashboard.annualLimit - dashboard.yearTotalIncome).toLocaleString()} ₽`;
        limitWarning.style.color = 'orange';
        document.getElementById('progressFill').style.background = '#ff9800';
    } else {
        limitWarning.textContent = '';
        document.getElementById('progressFill').style.background = '#28A745';
    }
}

// ДОБАВЛЕНИЕ ДОХОДА
function handleAddIncome() {
    const amount = parseFloat(document.getElementById('incomeAmount').value);
    const sourceType = parseInt(document.getElementById('incomeSourceType').value);
    const sourceName = document.getElementById('incomeSourceName').value.trim();
    const serviceName = document.getElementById('incomeServiceName').value.trim();
    const incomeDate = document.getElementById('incomeDate').value;
    const isCash = document.getElementById('incomeIsCash').value === 'true';
    
    if (!amount || amount <= 0) {
        alert('Введите корректную сумму');
        return;
    }
    
    if (!sourceName || !serviceName) {
        alert('Введите название плательщика и услуги');
        return;
    }
    
    dataService.addIncome(currentUserId, amount, sourceType, sourceName, serviceName, incomeDate, isCash);
    
    document.getElementById('incomeModal').style.display = 'none';
    
    // Очистка формы
    document.getElementById('incomeAmount').value = '';
    document.getElementById('incomeSourceName').value = '';
    document.getElementById('incomeServiceName').value = '';
    
    showDashboard();
    alert('Доход успешно добавлен!');
}

// ИСТОРИЯ ДОХОДОВ
function showIncomesHistory() {
    const incomes = dataService.getIncomesByUser(currentUserId);
    
    if (incomes.length === 0) {
        alert('У вас пока нет добавленных доходов.');
        return;
    }
    
    let message = '=== ИСТОРИЯ ДОХОДОВ ===\n\n';
    incomes.forEach(income => {
        message += `📅 ${new Date(income.incomeDate).toLocaleDateString()}\n`;
        message += `💰 ${income.amount.toLocaleString()} ₽\n`;
        message += `👤 ${income.sourceType === 1 ? 'Физлицо' : 'Юрлицо'}: ${income.sourceName}\n`;
        message += `📝 Услуга: ${income.serviceName}\n`;
        message += `💳 ${income.isCash ? 'Наличные' : 'Безналичный'}\n`;
        message += '────────────────────\n';
    });
    
    alert(message);
}

// ИСТОРИЯ НАЛОГОВ
function showTaxesHistory() {
    const taxPayments = dataService.getTaxPayments(currentUserId);
    const currentTax = dataService.getCurrentMonthTax(currentUserId);
    const unpaidTotal = dataService.getUnpaidTaxTotal(currentUserId);
    
    let message = '=== НАЛОГИ И ПЛАТЕЖИ ===\n\n';
    message += '📊 ТЕКУЩИЙ МЕСЯЦ:\n';
    message += `   Налог к уплате: ${currentTax ? currentTax.taxAmount.toLocaleString() : 0} ₽\n`;
    message += `   Общая задолженность: ${unpaidTotal.toLocaleString()} ₽\n\n`;
    message += '📅 ИСТОРИЯ НАЛОГОВ:\n';
    
    taxPayments.forEach(tax => {
        const date = new Date(tax.paymentMonth);
        message += `\n${date.toLocaleString('ru', { month: 'long', year: 'numeric' })}\n`;
        message += `   Сумма налога: ${tax.taxAmount.toLocaleString()} ₽\n`;
        message += `   Статус: ${tax.paymentStatus === 0 ? 'Не оплачен' : tax.paymentStatus === 1 ? 'Частично' : 'Оплачен'}\n`;
    });
    
    alert(message);
}

// НАСТРОЙКИ
function openSettingsModal() {
    const user = dataService.getUserById(currentUserId);
    if (!user) return;
    
    document.getElementById('settingsFullName').value = user.fullName;
    document.getElementById('settingsPhone').value = user.phone;
    document.getElementById('settingsEmail').value = user.email;
    document.getElementById('settingsRegion').value = user.region;
    
    document.getElementById('settingsModal').style.display = 'flex';
}

function handleSaveSettings() {
    const user = dataService.getUserById(currentUserId);
    if (!user) return;
    
    user.fullName = document.getElementById('settingsFullName').value.trim();
    user.phone = document.getElementById('settingsPhone').value.trim();
    user.email = document.getElementById('settingsEmail').value.trim();
    user.region = document.getElementById('settingsRegion').value;
    
    dataService.updateUser(user);
    
    document.getElementById('settingsModal').style.display = 'none';
    showDashboard();
    alert('Настройки сохранены!');
}

// ИНФОРМАЦИЯ
function showInfo() {
    const message = `ℹ ИНФОРМАЦИЯ О САМОЗАНЯТОСТИ

❓ Может ли самозанятый работать с юридическими лицами?
Да, самозанятый может работать как с физическими, так и с юридическими лицами. Для юрлиц налоговая ставка составляет 6%, для физлиц — 4%.

❓ Что будет, если не платить налог вовремя?
За просрочку уплаты налога начисляются пени в размере 1/300 ключевой ставки ЦБ РФ за каждый день просрочки.

❓ Какой лимит дохода для самозанятых?
Максимальный годовой доход для самозанятых составляет 2.4 миллиона рублей.

❓ Нужно ли платить страховые взносы?
Самозанятые освобождены от обязательной уплаты страховых взносов. Период самозанятости НЕ идет в пенсионный стаж.

📌 НАЛОГОВЫЙ ВЫЧЕТ:
Новые самозанятые получают бонус 10 000 ₽. Этот вычет можно использовать для уменьшения налога.

📌 СТРАХОВЫЕ ВЗНОСЫ:
Самозанятые НЕ платят обязательные страховые взносы. Но период самозанятости НЕ идет в пенсионный стаж. Для формирования стажа можно делать добровольные взносы в СФР.`;
    
    alert(message);
}

function openModal(modalId) {
    document.getElementById(modalId).style.display = 'flex';
}

// ЗАПУСК
init();