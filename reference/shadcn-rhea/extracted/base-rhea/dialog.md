#### `Dialog`  (data-slot: dialog)

#### `DialogTrigger`  (data-slot: dialog-trigger)

#### `DialogPortal`  (data-slot: dialog-portal)

#### `DialogClose`  (data-slot: dialog-close)

#### `DialogOverlay`  (data-slot: dialog-overlay)
- `fixed inset-0 isolate z-50 bg-black/30 duration-100 supports-backdrop-filter:backdrop-blur-sm data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0`

#### `DialogContent`  (data-slot: dialog-content, dialog-close)  icons: XIcon
- `fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-6 rounded-[min(var(--radius-4xl),24px)] bg-popover p-6 text-sm text-popover-foreground shadow-xl ring-1 ring-foreground/5 duration-100 outline-none sm:max-w-md dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`
- `absolute top-4 right-4 bg-secondary`
- `sr-only`

#### `DialogHeader`  (data-slot: dialog-header)
- `flex flex-col gap-1.5`

#### `DialogFooter`  (data-slot: dialog-footer)
- `flex flex-col-reverse gap-2 sm:flex-row sm:justify-end`
- `outline`

#### `DialogTitle`  (data-slot: dialog-title)
- `cn-font-heading text-base leading-none font-medium`

#### `DialogDescription`  (data-slot: dialog-description)
- `text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground`

