# Quick Troubleshooting Guide - React + Laravel Conversions

Fast reference for common issues and their fixes.

---

## ⚡ 30-Second Fixes

### "Cannot read properties of null (reading 'component')" ⭐ MOST COMMON

**THE FIX** (1 change, 30 seconds):
```bash
# Edit: resources/views/app.blade.php
# Change line 15 from:
#   <div id="app" data-page="{{ json_encode($page) }}"></div>
# To:
#   <div id="app" data-page="{!! json_encode($page) !!}"></div>

# Key: {{ }} = HTML-escape (breaks JSON)
#      {!! !!} = raw output (correct for JSON)
```

**Why this fixes it:**
- Blade's `{{ }}` converts `"` to `&quot;`, breaking JSON
- Inertia can't parse broken JSON, so page data is null
- Using `{!! !!}` outputs raw JSON that Inertia can parse

**Verify it's fixed:**
```javascript
// In browser console (F12 → Console)
var data = document.getElementById('app').getAttribute('data-page');
JSON.parse(data);  // Should parse without error
```

**Detailed diagnosis if above doesn't work:**
1. Check: `console.log(document.getElementById('app')?.getAttribute('data-page'));`
2. If you see `&quot;` → Use the fix above
3. If you see valid JSON → Check Laravel logs: `tail -f storage/logs/laravel.log`
4. If `null` → Your blade file is broken or missing

---

### "View [app] not found"
1. **Create file**: `touch resources/views/app.blade.php`
2. **Add content**: Copy from [DEBUGGING_REACT_INERTIA_ERRORS.md](./DEBUGGING_REACT_INERTIA_ERRORS.md#2-view-app-not-found)
3. **Rebuild**: `npm run build`
4. **Clear**: `php artisan view:clear`

### "Blank page, no errors"
1. **Check layout**: Does your page component have a layout assigned?
   ```javascript
   PageName.layout = (page) => <App>{page}</App>;
   ```
2. **Check import**: Make sure all layout imports exist
3. **Rebuild**: `npm run build`

### Module not found errors
1. **List missing files**: `npm run build` output shows file name
2. **Create it**: `touch resources/js/Pages/MissingComponent.jsx`
3. **Add stub**:
   ```javascript
   export default function MissingComponent() {
       return <div>Component placeholder</div>;
   }
   ```
4. **Rebuild**: `npm run build`

### CSRF token errors (419)
1. **Verify middleware order** in `app/Http/Kernel.php`:
   ```php
   \Illuminate\Session\Middleware\StartSession::class,
   \App\Http\Middleware\VerifyCsrfToken::class,  // After session
   ```
2. **Use Form helper** in React:
   ```javascript
   import { Form } from '@inertiajs/react';
   <Form method="post" action="/submit">...</Form>
   ```

---

## 🔍 Diagnostic Commands

### Check if app.blade.php has correct content
```bash
grep -c 'id="app"' resources/views/app.blade.php
# Should output: 1
```

### Check if middleware is configured
```bash
grep -c 'HandleInertiaRequests' app/Http/Kernel.php
# Should output: 1
```

### Check if all controller routes use inertia()
```bash
grep -c 'return inertia(' app/Http/Controllers/*.php
# Should show high number (depends on project)
```

### Verify build succeeded
```bash
npm run build 2>&1 | grep "✓ built"
# Should output: ✓ built in X.XXs
```

### List all pages that exist
```bash
find resources/js/Pages -name "*.jsx" -type f | wc -l
# Should show component count
```

---

## 🛠️ Full Reset (Nuclear Option)

If nothing works, completely rebuild everything:

```bash
# 1. Clear everything
rm -rf public/build node_modules package-lock.json
php artisan view:clear
php artisan cache:clear
php artisan config:clear

# 2. Reinstall
npm install
composer install

# 3. Rebuild
npm run build

# 4. Test
php artisan serve  # In another terminal

# Then visit http://localhost:8000 in browser
# Check console (F12) for errors
```

---

## 🔗 Check Network Issues

**In Browser DevTools (F12 → Network tab):**

1. Visit your page
2. Look at the main HTML request
3. Click on it → "Response" tab
4. Search for `<div id="app"`
5. Should see: `<div id="app" data-page='{"component":"..."...}'>`

If you DON'T see that div:
- Your blade file isn't rendering
- Check Laravel logs for blade/view errors

---

## 📝 Verification Checklist (2 minutes)

Run these in order to verify everything is configured:

```bash
# 1. Check blade file exists
[ -f resources/views/app.blade.php ] && echo "✅ Blade file exists" || echo "❌ MISSING"

# 2. Check middleware configured
grep -q "HandleInertiaRequests" app/Http/Kernel.php && echo "✅ Middleware configured" || echo "❌ MISSING"

# 3. Check app.jsx exists
[ -f resources/js/app.jsx ] && echo "✅ app.jsx exists" || echo "❌ MISSING"

# 4. Check Pages directory has components
[ "$(ls resources/js/Pages/*.jsx 2>/dev/null | wc -l)" -gt 0 ] && echo "✅ Pages exist" || echo "❌ MISSING"

# 5. Try build
npm run build > /tmp/build.log 2>&1 && echo "✅ Build successful" || (echo "❌ Build failed" && tail -20 /tmp/build.log)
```

---

## 🚀 When to Use Which Guide

| Situation | Document | Why |
|-----------|----------|-----|
| "My page shows blank" | [DEBUGGING_REACT_INERTIA_ERRORS.md](./DEBUGGING_REACT_INERTIA_ERRORS.md) | Deep dive into root causes |
| "I see an error, need fix NOW" | This file (QUICK_TROUBLESHOOTING.md) | 30-60 second fixes |
| "Setting up conversion for first time" | [BLADE_TO_REACT_STEP_BY_STEP_GUIDE.md](./BLADE_TO_REACT_STEP_BY_STEP_GUIDE.md) | Complete setup process |
| "What do I do next?" | [README_CONVERSIONS.md](./README_CONVERSIONS.md) | Framework overview |

---

## 💡 Pro Tips

**Tip 1: Monitor Logs While Testing**
```bash
# Terminal 1: Watch Laravel logs
tail -f storage/logs/laravel.log

# Terminal 2: Serve the app
php artisan serve

# Terminal 3: Rebuild on changes (optional)
npm run dev  # Or: npm run build --watch
```

**Tip 2: Browser Console is Your Friend**
```javascript
// Always check these when page doesn't load:
document.getElementById('app')  // Should exist
window.Laravel  // Should have page data
console.error  // Should have no red messages
```

**Tip 3: Clear Before Testing**
```bash
# Always clear caches before testing changes:
php artisan view:clear && php artisan cache:clear && npm run build
```

**Tip 4: One Component at a Time**
When testing new conversions:
```php
// Test one route first
Route::get('/test-page', fn() => inertia('TestComponent'));

// If it works, add more routes
// If it fails, debug that one component first
```

---

## 🆘 If Still Stuck

1. **Post issue with:**
   - `npm run build` output (last 50 lines)
   - `tail -50 storage/logs/laravel.log`
   - Browser console error (full error message)
   - Which page/route was being accessed

2. **Check:**
   - Run the verification checklist above
   - Try the full reset
   - Check [DEBUGGING_REACT_INERTIA_ERRORS.md](./DEBUGGING_REACT_INERTIA_ERRORS.md) section 8 (Systematic Debugging Workflow)

3. **Last resort:**
   - Check if running latest versions: `npm list @inertiajs/react laravel-vite-plugin`
   - Check PHP version: `php -v` (should be 8.0+)
   - Check Node version: `node -v` (should be 16+)

---

**Last Updated**: 2026-12-08  
**Framework Version**: 1.0  
**Status**: Production Ready

