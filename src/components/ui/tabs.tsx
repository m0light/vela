import * as TabsPrimitive from '@radix-ui/react-tabs';
import { createContext, forwardRef, useContext } from 'react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { appLanguageDirection, getAppLanguage } from '@/lib/i18n';
import { cn } from '@/lib/utils/cn';

type TabsVariant = 'underline' | 'segmented';
const TabsVariantContext = createContext<TabsVariant>('underline');

export interface TabsProps extends ComponentPropsWithoutRef<typeof TabsPrimitive.Root> {
  variant?: TabsVariant;
}

export function Tabs({
  variant = 'underline',
  className,
  children,
  ...rest
}: TabsProps): ReactNode {
  return (
    <TabsVariantContext.Provider value={variant}>
      {/* Radix defaults to LTR; keep its keyboard and layout direction aligned. */}
      <TabsPrimitive.Root
        dir={rest.dir ?? appLanguageDirection(getAppLanguage())}
        className={cn('w-full', className)}
        {...rest}
      >
        {children}
      </TabsPrimitive.Root>
    </TabsVariantContext.Provider>
  );
}

export type TabsListProps = ComponentPropsWithoutRef<typeof TabsPrimitive.List>;

export const TabsList = forwardRef<HTMLDivElement, TabsListProps>(function TabsList(
  { className, ...rest },
  ref,
) {
  const variant = useContext(TabsVariantContext);
  return (
    <TabsPrimitive.List
      ref={ref}
      className={cn(
        'flex items-center gap-1',
        variant === 'underline'
          ? 'border-b border-border'
          : 'rounded-full border border-border bg-surface-soft p-1.5',
        className,
      )}
      {...rest}
    />
  );
});
TabsList.displayName = 'TabsList';

export type TabsTriggerProps = ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>;

export const TabsTrigger = forwardRef<HTMLButtonElement, TabsTriggerProps>(function TabsTrigger(
  { className, ...rest },
  ref,
) {
  const variant = useContext(TabsVariantContext);
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      className={cn(
        'text-small font-strong px-4 py-2 text-muted transition-colors duration-[var(--dur-fast)]',
        'hover:text-text data-[state=active]:text-text',
        variant === 'underline'
          ? '-mb-px rounded-t-md border-b-2 border-transparent data-[state=active]:border-accent'
          : 'rounded-full data-[state=active]:bg-text data-[state=active]:text-inverse',
        className,
      )}
      {...rest}
    />
  );
});
TabsTrigger.displayName = 'TabsTrigger';

export type TabsContentProps = ComponentPropsWithoutRef<typeof TabsPrimitive.Content>;

export const TabsContent = forwardRef<HTMLDivElement, TabsContentProps>(function TabsContent(
  { className, ...rest },
  ref,
) {
  return (
    <TabsPrimitive.Content
      ref={ref}
      className={cn('mt-4 focus-visible:rounded-md', className)}
      {...rest}
    />
  );
});
TabsContent.displayName = 'TabsContent';
