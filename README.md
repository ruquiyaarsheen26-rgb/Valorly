 <div align="center">

# 💰 Valorly

### Your money, your control.

A personal finance tracker designed to make managing money simpler. Track income and expenses, organise savings goals, explore spending insights and plan future purchases — all in one place.

[🚀 **Live Demo**](https://ruquiyaarsheen26-rgb.github.io/Valorly/)

![HTML5](https://img.shields.io/badge/HTML5-083A4F?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-407E8C?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-A58D66?style=for-the-badge&logo=javascript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)
![Chart.js](https://img.shields.io/badge/Chart.js-083A4F?style=for-the-badge&logo=chartdotjs&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-5A3FC0?style=for-the-badge&logo=pwa&logoColor=white)

</div>

---

## 📸 Preview

<!-- Add screenshots of your Valorly application here -->

## ✨ Features

- 🌳 **Tree Pattern Lock:** An interactive SVG-based pattern lock for an additional layer of app access protection.
- 🔐 **User Authentication:** Sign up, log in and manage individual accounts using Supabase Auth.
- 👤 **Guest Mode:** Explore the application without creating an account.
- 💰 **Income & Expense Tracking:** Record transactions with categories, amounts, dates and notes.
- 🏠 **Dashboard:** View balance, income, expenses and savings rate at a glance.
- 🍩 **Spending Insights:** Visualise spending patterns using interactive Chart.js charts.
- 📊 **Financial Analysis:** Explore category-wise spending, transaction counts and averages.
- 🎯 **Big Purchase Planner:** Evaluate planned purchases using financial activity.
- 🫙 **Savings Jars:** Create savings goals and track progress towards targets.
- 🧾 **Transaction History:** View recorded financial transactions.
- 🏆 **Little Wins:** Track no-spend streaks and celebrate saving habits.
- 📱 **Responsive Design:** Optimised for desktop and mobile screens.
- 📲 **Progressive Web App:** Installable application experience with a service worker and cached app resources.

## 💾 Storage Architecture

Valorly uses a hybrid storage approach combining local browser storage and cloud-based storage.

| Storage | Purpose |
|---|---|
| Local Storage | Keeps locally available application data and supports guest usage |
| Supabase Auth | Handles user registration and authentication |
| Supabase Database | Stores financial records for authenticated users |
| Service Worker Cache | Caches application resources for faster loading and offline access |

### Supabase Database

The application uses three primary database tables:

- `transactions` – Income and expense records.
- `purchase_plans` – Planned purchases and target dates.
- `savings_jars` – Savings goals and progress.

### Security

- Supabase Row Level Security (RLS) policies restrict database records to their respective authenticated users.
- Supabase authentication manages user accounts.
- The frontend uses a Supabase publishable key.
- Database authentication and financial data requests require an internet connection.

*Note: Offline caching makes the application shell available; it does not automatically synchronise offline financial changes with the cloud.*

## 🛠️ Built With

| Technology | Purpose |
|---|---|
| HTML5 | Application structure |
| CSS3 | Styling and responsive layouts |
| JavaScript | Application logic and interactions |
| Chart.js | Financial charts and visualisations |
| Supabase | Authentication and cloud database |
| Local Storage | Browser-side data storage |
| Service Workers | App caching and PWA functionality |
| GitHub Pages | Hosting and deployment |

## 🚀 Run Locally

1. Clone or download this repository.
2. Open the project folder in VS Code.
3. Configure your Supabase project URL and publishable key in the appropriate configuration file.
4. Run the application using VS Code Live Server.
5. Open the local development URL in your browser.

**Note:** Service worker registration and PWA installation require a secure context such as HTTPS or localhost.

## 🧠 What I Learned

- 💡 Implementing hybrid local and cloud storage.
- 🔐 Integrating authentication using Supabase.
- 🛡️ Understanding Row Level Security and user-specific database access.
- 🖐️ Building an interactive pattern lock using SVG and pointer events.
- 📈 Converting financial transactions into meaningful insights.
- 🧩 Managing multiple application screens using JavaScript.
- 📱 Configuring a Progressive Web App with a manifest and service worker.
- 💰 Handling monetary values in paise to minimise decimal precision errors.

## 🔮 Future Improvements

- [ ] 💸 Monthly budgets with progress indicators.
- [ ] 📤 Export financial reports as CSV.
- [ ] ✏️ Edit and delete transactions.
- [ ] 🔄 Improved offline transaction queue and automatic cloud synchronisation.
- [ ] 📊 Advanced financial reports and monthly comparisons.
- [ ] 🔔 Savings reminders and budget notifications.
- [ ] 📱 Dedicated Android app packaging.

---

<div align="center">

**Made with 💛 by [Ruquiya](https://github.com/ruquiyaarsheen26-rgb)**

*Valorly — Your money, your control.*

</div>
