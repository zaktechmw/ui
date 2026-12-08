# Debugging React + Inertia.js Errors in Laravel-to-React Conversions

This guide captures common errors encountered when converting Laravel Blade templates to React with Inertia.js and provides systematic debugging approaches.

## 1. "Cannot read properties of null (reading 'component')" 

### Error Location
- **Browser Console**: `Uncaught (in promise) TypeError: Cannot read properties of null (reading 'component')`
- **File**: `app.jsx:9` (or similar line in app.jsx)

### Root Causes

#### A. Missing or Null `#app` Element in app.blade.php
The Inertia hydration expects a `<div id="app">` element with the page data.

**Problem Code:**
```blade
<body>
    <!-- Missing: <div id="app" data-page="{{ json_encode($page) }}"></div> -->
</body>
```

**Fix:**
```blade
<body>
    <div id="app" data-page="{{ json_encode($page) }}"></div>
</body>
```

#### B. HandleInertiaRequests Middleware Not in Web Middleware Group
If the Inertia middleware isn't applied, `$page` won't be available in the blade.

**Check in `app/Http/Kernel.php`:**
```php
protected $middlewareGroups = [
    'web' => [
        // ... other middleware ...
        \App\Http\Middleware\HandleInertiaRequests::class,  // ← MUST be here
    ],
];
```

#### C. Incorrect `$rootView` in Middleware
The middleware references the blade file name. If this doesn't exist, middleware fails silently.

**In `app/Http/Middleware/HandleInertiaRequests.php`:**
```php
protected $rootView = 'app';  // ← Must match resources/views/app.blade.php
```

#### D. app.jsx Not Properly Initializing Inertia
The `createInertiaApp` callback must properly handle the DOM element and render the component.

**Problem Code:**
```javascript
createInertiaApp({
    // ...
    setup({ el, App, props }) {
        createRoot(el).render(<App {...props} />);  // ← No null checks
    },
});
```

**Fixed Code:**
```javascript
createInertiaApp({
    // ...
    setup({ el, App, props }) {
        if (!el) {
            console.error('Root element #app not found in DOM');
            console.error('Document body:', document.body.innerHTML.substring(0, 500));
            return;
        }
        
        console.log('App props:', props);  // Log page data for debugging
        
        const root = createRoot(el);
        root.render(<App {...props} />);
    },
})
    .catch((err) => {
        console.error('Inertia app initialization failed:', err);
        console.error('Error stack:', err.stack);
    });
```

#### E. JSON Data HTML-Encoded in data-page Attribute ⭐ **MOST COMMON**
The blade file uses `{{ json_encode($page) }}` which escapes HTML entities, breaking JSON parsing.

**Problem Code:**
```blade
<!-- This HTML-encodes the JSON, converting " to &quot; -->
<div id="app" data-page="{{ json_encode($page) }}"></div>

<!-- Results in invalid JSON: -->
<!-- data-page="{&quot;component&quot;:&quot;NovaHome&quot;...}" -->
```

**Error Result:**
```
TypeError: Cannot read properties of null (reading 'component')
```
Inertia can't parse the malformed JSON, so page data is null.

**Fix:**
```blade
<!-- Use unescaped output for raw JSON -->
<div id="app" data-page="{!! json_encode($page) !!}"></div>

<!-- Results in valid JSON: -->
<!-- data-page="{"component":"NovaHome"...}" -->
```

**Verification:**
```bash
# Check in browser console (F12)
console.log(document.getElementById('app').getAttribute('data-page'))

# Should show: {"component":"NovaHome","props":{...}}
# NOT: {&quot;component&quot;:&quot;NovaHome&quot;...}
```

#### F. Page Component Resolution Failing
The `resolvePageComponent` might not find the component file due to glob path mismatch.

**Problem Code:**
```javascript
resolve: (name) => resolvePageComponent(
    `./Pages/${name}.jsx`,
    import.meta.glob('./Pages/**/*.jsx'),  // ← Glob path might not match all subdirectories
),
```

**Fixed Code:**
```javascript
resolve: (name) => {
    console.log('Resolving page:', name);  // Debug which page is being loaded
    return resolvePageComponent(
        `./Pages/${name}.jsx`,
        import.meta.glob('./Pages/**/*.jsx'),
    );
},
```

### Debugging Steps

**Step 1: Check the DOM**
```javascript
// In browser console
console.log(document.getElementById('app'));  // Should exist and have data-page attribute
console.log(document.getElementById('app')?.getAttribute('data-page'));  // Should show page data
```

**Step 2: Check Network Response**
```bash
# In terminal, test the route
curl -s http://localhost:8000/ | grep -A 5 '<div id="app"'
# Should see: <div id="app" data-page="{&quot;component&quot;:...}"></div>
```

**Step 3: Check Laravel Logs**
```bash
tail -f storage/logs/laravel.log
# Should NOT show errors when visiting the page
```

**Step 4: Enable App.jsx Logging**
Add console logs in `resources/js/app.jsx`:
```javascript
createInertiaApp({
    title: (title) => `${title} - ${appName}`,
    resolve: (name) => {
        console.log('Resolving page:', name);  // ← Which page?
        return resolvePageComponent(
            `./Pages/${name}.jsx`,
            import.meta.glob('./Pages/**/*.jsx'),
        );
    },
    setup({ el, App, props }) {
        console.log('Setup called with:', { el, App, props });  // ← All available?
        // ... rest of setup
    },
});
```

### Complete Verification Checklist

- [ ] `resources/views/app.blade.php` exists
- [ ] `resources/views/app.blade.php` has `<div id="app" data-page="{{ json_encode($page) }}"></div>`
- [ ] `app/Http/Middleware/HandleInertiaRequests.php` exists with `protected $rootView = 'app'`
- [ ] `HandleInertiaRequests::class` is in `app/Http/Kernel.php` web middleware group
- [ ] `resources/js/app.jsx` exists with `createInertiaApp()` call
- [ ] `resources/js/app.jsx` has proper error handling and logging
- [ ] Controllers return `inertia('PageName', [...data])` not `view('...')`
- [ ] React components exist in `resources/js/Pages/PageName.jsx`
- [ ] `npm run build` completes without errors
- [ ] Browser console shows no errors when accessing the page

---

## 2. "View [app] not found"

### Error Location
- **Browser**: Shows Laravel error page "View [app] not found"
- **Console**: PHP/Laravel error

### Root Cause
The blade file `resources/views/app.blade.php` doesn't exist OR the middleware's `$rootView` points to the wrong filename.

### Fix

**Create the file:**
```bash
touch resources/views/app.blade.php
```

**Add content:**
```blade
<!doctype html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title inertia>{{ config('app.name', 'Laravel') }}</title>
    @vite('resources/css/app.css')
    @vite('resources/js/app.jsx')
</head>
<body>
    <div id="app" data-page="{{ json_encode($page) }}"></div>
</body>
</html>
```

**Verify middleware:**
```php
// app/Http/Middleware/HandleInertiaRequests.php
class HandleInertiaRequests extends Middleware
{
    protected $rootView = 'app';  // ← This file exists
}
```

---

## 3. Blank Page (No Errors)

### Symptoms
- Page loads but shows nothing
- No console errors
- Network request returns 200 OK

### Root Causes

#### A. Missing Layout Assignment
Page components without layout assignments might not render properly.

**Add to your page component:**
```javascript
// resources/js/Pages/YourPage.jsx
export default function YourPage() {
    // ... component code
}

YourPage.layout = (page) => <App>{page}</App>;
```

#### B. Component Not Default Export
Inertia expects a default export from page components.

**Problem:**
```javascript
export function MyPage() { }  // ← Named export
```

**Fix:**
```javascript
export default function MyPage() { }  // ← Default export
```

#### C. Wrong Component Path in Controller
If the controller references a component that doesn't exist, Inertia silently fails.

**Problem:**
```php
return inertia('Admin/Users');  // ← But component is in Admin/Users/Index.jsx
```

**Fix:**
```php
return inertia('Admin/Users/Index');
```

---

## 4. "Cannot find module" or "Failed to resolve"

### Error Location
- Browser console
- Build logs (npm run build)

### Symptoms
```
Error: Cannot find module '@/Pages/NonExistent.jsx'
```

### Root Causes

#### A. Missing Component File
The controller references a component that wasn't created.

**Solution:**
```bash
# Create the missing component
touch resources/js/Pages/ComponentName.jsx
```

Add minimal content:
```javascript
export default function ComponentName() {
    return <div>Component content</div>;
}
```

#### B. Import Path Mismatch
Case sensitivity or path issues in imports.

**Problem (Windows):**
```javascript
import Component from '@/pages/MyComponent';  // ← lowercase 'pages'
// But actual folder is 'Pages' (capital P)
```

**Fix:**
```javascript
import Component from '@/Pages/MyComponent';  // ← Match actual folder name
```

#### C. Missing Alias Configuration
If using `@/` alias but it's not configured in Vite.

**Check `vite.config.js`:**
```javascript
export default defineConfig({
    plugins: [
        laravel({
            input: ['resources/css/app.css', 'resources/js/app.jsx'],
            refresh: true,
        }),
        react(),
    ],
    resolve: {
        alias: {
            '@': '/resources/js',  // ← Ensure this is configured
        },
    },
});
```

---

## 5. Missing Layout Files

### Symptoms
- Build fails with "Cannot resolve '@/Layouts/AppLayout'"
- Pages reference layouts that don't exist

### Common Layout Files Needed
Create these if your auto-converted components reference them:

**`resources/js/Layouts/App.jsx`** - For authenticated admin pages
```javascript
import { usePage } from '@inertiajs/react';

export default function App({ children }) {
    const { auth } = usePage().props;
    
    return (
        <div>
            {/* Sidebar, header, etc. */}
            {children}
        </div>
    );
}
```

**`resources/js/Layouts/Front.jsx`** - For public-facing pages
```javascript
export default function Front({ children }) {
    return (
        <div>
            {/* Public nav, header, etc. */}
            {children}
        </div>
    );
}
```

**`resources/js/Layouts/Guest.jsx`** - For login/register
```javascript
export default function Guest({ children }) {
    return (
        <div>
            {children}
        </div>
    );
}
```

---

## 6. Session/CSRF Token Not Working

### Symptoms
- Forms submit with CSRF token errors
- Session data lost between requests
- 419 "Token Mismatch" errors

### Causes
1. CSRF token not injected into forms
2. Session middleware missing
3. Cookies not persisted

### Solutions

**Ensure middleware order in `app/Http/Kernel.php`:**
```php
protected $middlewareGroups = [
    'web' => [
        \App\Http\Middleware\EncryptCookies::class,
        \Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse::class,
        \Illuminate\Session\Middleware\StartSession::class,  // ← MUST be before CSRF
        \App\Http\Middleware\VerifyCsrfToken::class,  // ← CSRF after session
        \App\Http\Middleware\HandleInertiaRequests::class,
    ],
];
```

**Use Inertia's Form helper:**
```javascript
import { Form } from '@inertiajs/react';

export default function MyForm() {
    return (
        <Form method="post" action="/submit">
            {/* CSRF token auto-added */}
            <input type="text" name="field" />
            <button>Submit</button>
        </Form>
    );
}
```

---

## 7. HMR (Hot Module Reload) Not Working

### Symptoms
- Changes to React components don't reflect without full page refresh
- Dev mode building seems slow
- Browser console shows HMR warnings

### Causes
- Vite dev server not running
- HMR configuration mismatch
- Port conflicts

### Solutions

**Start dev server:**
```bash
npm run dev
```

**Check HMR config in `vite.config.js`:**
```javascript
export default defineConfig({
    // ...
    server: {
        hmr: {
            host: 'localhost',
            port: 5173,
        },
    },
});
```

**For remote/VM development:**
```javascript
server: {
    host: '0.0.0.0',  // Allow external connections
    hmr: {
        host: 'your-domain.com',  // External hostname
        port: 5173,
    },
},
```

---

## 8. Build Size Issues

### Symptoms
- Build takes >10 seconds
- Bundle size > 500KB minified
- Build output unclear

### Solutions

**Check what's in the bundle:**
```bash
npm install --save-dev vite-plugin-visualizer
```

Then add to `vite.config.js`:
```javascript
import { visualizer } from 'vite-plugin-visualizer';

export default defineConfig({
    plugins: [
        // ... other plugins
        visualizer({
            open: true,  // Opens in browser after build
        }),
    ],
});
```

**Common causes:**
- Multiple copies of React library
- Unused dependencies
- Large image assets not optimized

---

## Systematic Debugging Workflow

When you encounter an error:

1. **Check Browser Console**
   ```javascript
   // Open DevTools (F12) → Console tab
   // Look for red error messages
   console.log('Debug:', window);  // Check if app is loaded
   ```

2. **Check Network Tab**
   - Look for failed requests
   - Check response body of HTML request
   - Ensure `data-page` attribute exists

3. **Check Laravel Logs**
   ```bash
   tail -f storage/logs/laravel.log
   ```

4. **Test the Route Directly**
   ```bash
   php artisan route:list | grep -i "your-route"
   curl -v http://localhost:8000/your-route
   ```

5. **Rebuild and Clear**
   ```bash
   rm -rf public/build
   npm run build
   php artisan view:clear
   php artisan cache:clear
   ```

6. **Check Configuration**
   - `config/app.php` - Application name, timezone
   - `config/inertia.php` - If it exists
   - `app/Http/Kernel.php` - Middleware order
   - `app/Http/Middleware/HandleInertiaRequests.php` - Root view

---

## Prevention Strategies for Future Conversions

### During Setup Phase
- [ ] Create `resources/views/app.blade.php` BEFORE any blade2react conversion
- [ ] Create all needed layout files before running converter
- [ ] Verify middleware configuration matches Inertia requirements
- [ ] Add error logging to `app.jsx` before deployment

### During Conversion Phase
- [ ] Test each converted component individually
- [ ] Run `npm run build` after every 10-20 component conversions
- [ ] Verify routes connect to actual components in controllers
- [ ] Check generated components for missing imports or bad paths

### After Conversion Phase
- [ ] Test all major routes in browser with DevTools open
- [ ] Check Network tab for failed requests
- [ ] Review Laravel logs for middleware or controller errors
- [ ] Perform full build with `npm run build` and check output
- [ ] Test forms and CSRF token submission
- [ ] Test with JavaScript disabled to find broken links

---

## Additional Resources

- **Inertia.js Docs**: https://inertiajs.com/
- **React Documentation**: https://react.dev/
- **Vite Documentation**: https://vitejs.dev/
- **Laravel Vite Plugin**: https://github.com/laravel/vite-plugin
- **Debugging Tools**: 
  - React DevTools (Chrome extension)
  - Vite DevTools (Chrome extension)
  - Laravel Debugbar (Composer package)

