#### `DropdownMenu`  (data-slot: dropdown-menu)

#### `DropdownMenuPortal`  (data-slot: dropdown-menu-portal)

#### `DropdownMenuTrigger`  (data-slot: dropdown-menu-trigger)

#### `DropdownMenuContent`  (data-slot: dropdown-menu-content)
- `isolate z-50 outline-none`
- `cn-menu-target cn-menu-translucent z-50 max-h-(--available-height) w-(--anchor-width) min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-2xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95`

#### `DropdownMenuGroup`  (data-slot: dropdown-menu-group)

#### `DropdownMenuLabel`  (data-slot: dropdown-menu-label)
- `px-2 py-1 text-xs text-muted-foreground data-inset:pl-7`

#### `DropdownMenuItem`  (data-slot: dropdown-menu-item)
- `group/dropdown-menu-item relative flex min-h-7 cursor-default items-center gap-2 rounded-xl px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive`

#### `DropdownMenuSub`  (data-slot: dropdown-menu-sub)

#### `DropdownMenuSubTrigger`  (data-slot: dropdown-menu-sub-trigger)  icons: ChevronRightIcon
- `flex min-h-7 cursor-default items-center gap-2 rounded-xl px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-popup-open:bg-accent data-popup-open:text-accent-foreground data-open:bg-accent data-open:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `cn-rtl-flip ml-auto`

#### `DropdownMenuSubContent`  (data-slot: dropdown-menu-sub-content)
- `cn-menu-target cn-menu-translucent w-auto min-w-[96px] rounded-2xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`

#### `DropdownMenuCheckboxItem`  (data-slot: dropdown-menu-checkbox-item, dropdown-menu-checkbox-item-indicator)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute right-2 flex items-center justify-center`

#### `DropdownMenuRadioGroup`  (data-slot: dropdown-menu-radio-group)

#### `DropdownMenuRadioItem`  (data-slot: dropdown-menu-radio-item, dropdown-menu-radio-item-indicator)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute right-2 flex items-center justify-center`

#### `DropdownMenuSeparator`  (data-slot: dropdown-menu-separator)
- `-mx-1 my-1 h-px bg-border/50`

#### `DropdownMenuShortcut`  (data-slot: dropdown-menu-shortcut)
- `ml-auto text-xs tracking-widest text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground`

