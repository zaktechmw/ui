# 📚 Blade-to-React Conversion: Complete Step-by-Step Guide for Future Apps

This guide documents **all lessons learned** from converting Eldridge and provides step-by-step instructions for converting any Laravel application from Blade to React with Inertia.

---

## 🎯 Pre-Conversion Checklist

Before starting any conversion, verify these prerequisites:

### 1. Environment Requirements
- [ ] Node.js 18+ installed
- [ ] npm 9+ installed
- [ ] PHP 8.0+ installed
- [ ] Git initialized in project
- [ ] All changes committed (or use `--force` flag)

### 2. Laravel Project Status
- [ ] Laravel 9+ or 10+ (Inertia support)
- [ ] Composer packages updated
- [ ] Database migrations run
- [ ] Routes working with Blade views

### 3. Identify Your Views
```bash
# Count Blade files to convert
find resources/views -name "*.blade.php" | wc -l

# List main controller methods
grep -r "public function" app/Http/Controllers/ | grep -E "(index|show|create|edit)" | wc -l
```

---

## 🔧 Step 1: Install Inertia & React Dependencies

### 1.1 Install Composer Packages
```bash
composer require inertiajs/inertia-laravel ziggy
```

### 1.2 Publish Inertia Configuration
```bash
php artisan inertia:install --typescript  # or without flag for JSX
```

### 1.3 Install npm Dependencies
```bash
npm install @inertiajs/react react react-dom ziggy-js
```

**Troubleshooting:**
- If npm install fails with `ERESOLVE`, check `laravel-vite-plugin` version
- It must support your Vite version:
  - Vite 8+ requires `laravel-vite-plugin` ^3.0
  - Vite 4 requires `laravel-vite-plugin` ^0.7

---

## 🏗️ Step 2: Set Up Inertia Layout

### 2.1 Create Root Inertia Blade Layout

**Location:** `resources/views/app.blade.php`

```blade
<!doctype html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title inertia>Your App Name</title>

    <!-- Vite CSS -->
    @vite('resources/css/app.css')
    
    <!-- Vite JS with Inertia support -->
    @vite('resources/js/app.jsx')
</head>
<body>
    <div id="app" data-page="{{ json_encode($page) }}"></div>
</body>
</html>
```

**Critical:** This replaces your old Blade layout. The `data-page` attribute is required by Inertia to hydrate React.

### 2.2 Create Inertia app.jsx Entry Point

**Location:** `resources/js/app.jsx`

```jsx
import './bootstrap';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createInertiaApp } from '@inertiajs/react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';

const appName = window.document.getElementsByTagName('title')[0]?.innerText || 'Your App';

createInertiaApp({
    title: (title) => `${title} - ${appName}`,
    resolve: (name) => resolvePageComponent(
        `./Pages/${name}.jsx`,
        import.meta.glob('./Pages/**/*.jsx'),
    ),
    setup({ el, App, props }) {
        createRoot(el).render(<App {...props} />);
    },
});
```

**What this does:**
- Resolves page components from `Pages/` folder
- Sets up Inertia app instance
- Mounts React to the `#app` div

### 2.3 Create HandleInertiaRequests Middleware

**Location:** `app/Http/Middleware/HandleInertiaRequests.php`

```php
<?php

namespace App\Http\Middleware;

use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    protected $rootView = 'app';

    public function share(Request $request): array
    {
        return array_merge(parent::share($request), [
            'appName' => fn () => config('app.name'),
            'auth' => fn () => [
                'user' => $request->user()?->only('id', 'name', 'email'),
                'roles' => $request->user()?->getRoleNames() ?? [],
            ],
        ]);
    }
}
```

**Key Points:**
- `$rootView = 'app'` must match your Blade layout filename
- Shared props are available in all React pages
- Share authentication data, roles, permissions here

### 2.4 Register Middleware in Kernel

**Location:** `app/Http/Kernel.php`

Add to `web` middleware group:

```php
protected $middlewareGroups = [
    'web' => [
        // ... existing middleware ...
        \App\Http\Middleware\HandleInertiaRequests::class,
    ],
];
```

---

## 🔄 Step 3: Update Controllers

### 3.1 Change View Responses to Inertia

**Before (Blade):**
```php
public function index() {
    $users = User::all();
    return view('admin.users', compact('users'));
}
```

**After (Inertia/React):**
```php
public function index() {
    $users = User::all();
    return inertia('Admin/Users/Index', ['users' => $users]);
}
```

**Rules:**
- Component path matches file structure: `Pages/Admin/Users/Index.jsx`
- Use camelCase for data keys: `users`, `departments`, `roles`
- Never pass Eloquent models directly (serialize with `->toArray()`)

### 3.2 Update All Controller Methods

```bash
# Find all view() calls
grep -r "return view(" app/Http/Controllers/

# Replace pattern:
# OLD: return view('path.to.view', compact(...))
# NEW: return inertia('Path/To/Component', [...])
```

**Example for all CRUD operations:**

```php
class UsersController extends Controller
{
    // LIST
    public function index() {
        return inertia('Admin/Users/Index', [
            'users' => User::paginate(15),
        ]);
    }

    // SHOW
    public function show(User $user) {
        return inertia('Admin/Users/Show', [
            'user' => $user,
        ]);
    }

    // CREATE
    public function create() {
        return inertia('Admin/Users/Create');
    }

    // STORE
    public function store(Request $request) {
        User::create($request->validated());
        return redirect()->route('users.index');
    }

    // EDIT
    public function edit(User $user) {
        return inertia('Admin/Users/Edit', [
            'user' => $user,
        ]);
    }

    // UPDATE
    public function update(Request $request, User $user) {
        $user->update($request->validated());
        return redirect()->route('users.show', $user);
    }

    // DELETE
    public function destroy(User $user) {
        $user->delete();
        return redirect()->route('users.index');
    }
}
```

---

## ⚛️ Step 4: Create React Components

### 4.1 Basic Page Component Structure

**Location:** `resources/js/Pages/Admin/Users/Index.jsx`

```jsx
import React from 'react';
import { Head, Link } from '@inertiajs/react';
import Layout from '@/Layouts/App';

export default function UsersIndex({ users }) {
    return (
        <>
            <Head title="Users" />
            <Layout>
                <div className="p-6">
                    <h1 className="text-3xl font-bold mb-6">Users Management</h1>

                    <Link href={route('users.create')} className="btn btn-primary">
                        Create User
                    </Link>

                    <table className="w-full mt-6">
                        <thead>
                            <tr>
                                <th>Name</th>
                                <th>Email</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {users.map((user) => (
                                <tr key={user.id}>
                                    <td>{user.name}</td>
                                    <td>{user.email}</td>
                                    <td>
                                        <Link href={route('users.edit', user.id)}>
                                            Edit
                                        </Link>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Layout>
        </>
    );
}
```

**Key Components:**
- `<Head>` - Sets page title
- `<Link>` - Inertia navigation (no full page reload)
- `route()` - Laravel route helper (requires Ziggy)
- Props from controller are destructured

### 4.2 Create Form Component

**Location:** `resources/js/Pages/Admin/Users/Create.jsx`

```jsx
import React from 'react';
import { Head, useForm } from '@inertiajs/react';
import Layout from '@/Layouts/App';

export default function CreateUser() {
    const { data, setData, post, errors, processing } = useForm({
        name: '',
        email: '',
        password: '',
    });

    const submit = (e) => {
        e.preventDefault();
        post(route('users.store'));
    };

    return (
        <>
            <Head title="Create User" />
            <Layout>
                <form onSubmit={submit} className="p-6 max-w-md">
                    <h1 className="text-2xl font-bold mb-6">Create User</h1>

                    <div className="mb-4">
                        <label className="block font-semibold mb-2">Name</label>
                        <input
                            type="text"
                            value={data.name}
                            onChange={(e) => setData('name', e.target.value)}
                            className={`w-full border ${
                                errors.name ? 'border-red-500' : 'border-gray-300'
                            } rounded px-3 py-2`}
                        />
                        {errors.name && (
                            <span className="text-red-500 text-sm">{errors.name}</span>
                        )}
                    </div>

                    <div className="mb-4">
                        <label className="block font-semibold mb-2">Email</label>
                        <input
                            type="email"
                            value={data.email}
                            onChange={(e) => setData('email', e.target.value)}
                            className={`w-full border ${
                                errors.email ? 'border-red-500' : 'border-gray-300'
                            } rounded px-3 py-2`}
                        />
                        {errors.email && (
                            <span className="text-red-500 text-sm">{errors.email}</span>
                        )}
                    </div>

                    <button
                        type="submit"
                        disabled={processing}
                        className="bg-blue-500 text-white px-6 py-2 rounded hover:bg-blue-600 disabled:opacity-50"
                    >
                        {processing ? 'Creating...' : 'Create'}
                    </button>
                </form>
            </Layout>
        </>
    );
}
```

**Form Handling:**
- `useForm()` hook manages form state
- `post()`, `put()`, `patch()`, `delete()` methods available
- Errors automatically available after submission
- `processing` state for disabling button during submission

### 4.3 Create Base Layout Component

**Location:** `resources/js/Layouts/App.jsx`

```jsx
import React from 'react';
import Navbar from '@/Components/Navbar';
import Sidebar from '@/Components/Sidebar';

export default function AppLayout({ children, auth, showSidebar }) {
    return (
        <div className="flex h-screen bg-gray-100">
            {showSidebar && <Sidebar />}
            
            <div className="flex-1 flex flex-col">
                <Navbar user={auth.user} />
                
                <main className="flex-1 overflow-y-auto">
                    {children}
                </main>
            </div>
        </div>
    );
}
```

**Layout Structure:**
- Receives shared props from middleware
- Wraps page content
- Provides consistent navigation/sidebar

---

## 🎨 Step 5: Handle Blade Components Migration

### 5.1 Identify Blade Includes

```bash
# Find all includes/components
grep -r "@include\|@component" resources/views/
```

### 5.2 Convert to React Components

**Before (Blade):**
```blade
@include('components.user-card', ['user' => $user])
```

**After (React):**
```jsx
import UserCard from '@/Components/UserCard';

<UserCard user={user} />
```

### 5.3 Create React Component Library

Organize in `resources/js/Components/`:
```
Components/
├── Navbar.jsx
├── Sidebar.jsx
├── UserCard.jsx
├── Form/
│   ├── Input.jsx
│   ├── Textarea.jsx
│   └── Select.jsx
├── Table/
│   ├── Table.jsx
│   ├── TableRow.jsx
│   └── TableCell.jsx
└── Modal.jsx
```

---

## 🚨 Step 6: Handle Edge Cases & Errors

### 6.1 Missing Blade Views Error

**Error:** "View [app] not found"

**Cause:** Inertia is looking for `resources/views/app.blade.php` but it doesn't exist

**Solution:**
1. Ensure `app.blade.php` exists in `resources/views/`
2. Check middleware sets correct `$rootView` name
3. Use `@vite()` directives in blade file

### 6.2 Missing Layout Files

**Error:** "Could not load ... Layouts/AdminLayout"

**Cause:** React pages reference layouts that don't exist

**Solution:**
1. Create missing layout files in `resources/js/Layouts/`
2. Use base layouts as fallback
3. Example: `Admin.jsx` can extend `App.jsx`

```jsx
import App from './App';

export default function AdminLayout({ children, ...props }) {
    return <App {...props}>{children}</App>;
}
```

### 6.3 Route Helper Not Available

**Error:** `route() is not defined`

**Cause:** Ziggy not properly installed

**Solution:**
```bash
composer require tightenco/ziggy
php artisan ziggy:generate
```

Then use in React:
```jsx
import { route } from 'ziggy-js';

<a href={route('users.index')}>Users</a>
```

---

## 🔐 Step 7: Middleware & Authentication

### 7.1 Protect React Routes

**In Controller:**
```php
public function edit(User $user) {
    // Authorization check
    $this->authorize('update', $user);
    
    return inertia('Users/Edit', ['user' => $user]);
}
```

**In React Component:**
```jsx
import { usePage } from '@inertiajs/react';

export default function UserEdit({ user }) {
    const { auth } = usePage().props;
    
    if (!auth.roles.includes('admin')) {
        return <div>Unauthorized</div>;
    }
    
    return <form>{/* ... */}</form>;
}
```

### 7.2 Session Flash Messages

**In Controller:**
```php
return redirect()->route('users.index')
    ->with('success', 'User created successfully!');
```

**In React:**
```jsx
import { usePage } from '@inertiajs/react';

export default function UserIndex() {
    const { flash } = usePage().props;
    
    return (
        <>
            {flash.success && (
                <div className="bg-green-100 text-green-800 p-4">
                    {flash.success}
                </div>
            )}
        </>
    );
}
```

---

## 🧪 Step 8: Testing & Validation

### 8.1 Build Verification

```bash
# Build for production
npm run build

# Check for errors in output
# File sizes should be reasonable
# No "Could not load" errors
```

### 8.2 Test Routes

```bash
# Start Laravel server
php artisan serve

# Visit your app
# Check browser console for errors
# Verify React components render
# Test form submissions
# Check authentication works
```

### 8.3 Common Test Cases

```bash
# Test home/landing page loads
curl http://127.0.0.1:8000/

# Test authenticated route
curl -b "cookies.txt" http://127.0.0.1:8000/users

# Test form submission
curl -X POST http://127.0.0.1:8000/users \
    -d "name=John&email=john@example.com" \
    -b "cookies.txt"
```

---

## 📋 Step 9: Create Component Mapping

### 9.1 Document Page Structure

Create a file mapping what converted to what:

```markdown
# Component Mapping

## Blade → React Conversion

### Admin Section
- resources/views/admin/users.blade.php → resources/js/Pages/Admin/Users/Index.jsx
- resources/views/admin/users/create.blade.php → resources/js/Pages/Admin/Users/Create.jsx
- resources/views/admin/users/edit.blade.php → resources/js/Pages/Admin/Users/Edit.jsx

### Public Section
- resources/views/home-page.blade.php → resources/js/Pages/HomePage.jsx
- resources/views/nova-products.blade.php → resources/js/Pages/NovaProducts.jsx

### Shared Components
- resources/views/components/navbar.blade.php → resources/js/Components/Navbar.jsx
- resources/views/components/sidebar.blade.php → resources/js/Components/Sidebar.jsx
```

---

## 🔧 Step 10: Deployment Script Setup

### 10.1 Create Deployment Pipeline

Create `scripts/deploy-and-convert.mjs` to automate:
1. Environment checking
2. Dependency detection
3. Installation
4. Build verification
5. Report generation

### 10.2 Add to package.json

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "deploy-and-convert": "node scripts/deploy-and-convert.mjs"
  }
}
```

---

## ✅ Post-Conversion Checklist

After completing conversion, verify:

- [ ] Root route `/` renders React page
- [ ] All controllers return `inertia()` responses
- [ ] Build succeeds: `npm run build`
- [ ] No console errors in browser
- [ ] Forms submit correctly
- [ ] Authentication works
- [ ] Flash messages appear
- [ ] Page navigation works (Inertia Links)
- [ ] Responsive design works on mobile
- [ ] All routes accessible
- [ ] Database queries work
- [ ] File uploads work (if applicable)
- [ ] API calls work (if applicable)

---

## 🎓 Lessons Learned from Eldridge Conversion

### Challenge 1: App Layout Configuration
**Issue:** Error "View [app] not found"
**Root Cause:** Incorrect or missing Inertia root blade layout
**Solution:** Create proper `resources/views/app.blade.php` with Inertia directives
**Prevention:** Use `@vite()` directives and ensure layout exists before migration

### Challenge 2: Missing React Layouts
**Issue:** "Could not load Layouts/User"
**Root Cause:** Generated components reference layouts that don't exist
**Solution:** Create missing layouts as simple wrappers around base layouts
**Prevention:** Create all layouts before running automated converter

### Challenge 3: app.jsx Misconfiguration
**Issue:** React app renders blank page or wrong component
**Root Cause:** app.jsx was trying to load custom App component instead of using Inertia
**Solution:** Use `createInertiaApp()` from `@inertiajs/react`
**Prevention:** Use proper Inertia boilerplate for app.jsx

### Challenge 4: Build Errors with Missing Dependencies
**Issue:** `npm run build` fails with ERESOLVE conflicts
**Root Cause:** Vite and laravel-vite-plugin version mismatch
**Solution:** Upgrade `laravel-vite-plugin` to ^3 for Vite 8
**Prevention:** Check compatibility matrix before install

### Challenge 5: Old Blade Views Still Being Loaded
**Issue:** Routes still showing old Blade content
**Root Cause:** Controllers still using `view()` instead of `inertia()`
**Solution:** Update all 29 controllers systematically
**Prevention:** Create helper script to find and replace all `view()` calls

---

## 🚀 Reusable Automation Scripts

### Script 1: Find All view() Calls
```bash
#!/bin/bash
echo "Finding all view() calls..."
grep -r "return view(" app/Http/Controllers/ | wc -l
```

### Script 2: Replace view() with inertia()
```bash
#!/bin/bash
# Replace pattern: return view('path', compact(...))
# With: return inertia('Path', [...])

find app/Http/Controllers -name "*.php" -exec sed -i \
  "s/return view('\([^']*\)',/return inertia('\U\1',/g" {} \;
```

### Script 3: Verify React Build
```bash
#!/bin/bash
npm run build && echo "✅ Build successful" || echo "❌ Build failed"
```

---

## 📚 Reference Resources

### Inertia.js Documentation
- [inertiajs.com](https://inertiajs.com)
- [Laravel Inertia Adapter](https://inertiajs.com/server-setup)
- [React Adapter](https://inertiajs.com/client-setup)

### Key Packages
- `@inertiajs/react` - React adapter
- `@inertiajs/inertia-laravel` - Laravel adapter
- `ziggy-js` - Route helper for JavaScript
- `laravel-vite-plugin` - Vite plugin for Laravel

### Common Issues & Solutions
1. **Routes not resolving** → Check Ziggy installation and route generation
2. **Props not passed** → Verify controller returns props in second argument
3. **Styles not loading** → Check `@vite()` directives in app.blade.php
4. **Authentication failing** → Verify middleware is registered in Kernel
5. **Components blank** → Check React DevTools for Inertia errors

---

## 🎉 Summary

Converting Blade to React with Inertia is a 10-step process:

1. ✅ Install Inertia & React
2. ✅ Set up Inertia layout
3. ✅ Update controllers
4. ✅ Create React components
5. ✅ Migrate Blade components
6. ✅ Handle edge cases
7. ✅ Set up middleware/auth
8. ✅ Test and validate
9. ✅ Document mapping
10. ✅ Create deployment script

**Key Lessons:**
- Plan before converting (identify all views/controllers)
- Create all layouts and components first
- Update controllers systematically
- Test frequently (especially builds)
- Document everything for reproducibility
- Create automation scripts for scaling

**Next Steps for Future Projects:**
Use this guide + deployment script to convert any Laravel app in hours instead of days!

