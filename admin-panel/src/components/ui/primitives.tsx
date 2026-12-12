import React from 'react';
import { cn } from '@/lib/utils';

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'bg-surface border border-subtle rounded-2xl shadow-[0_1px_2px_rgba(16,24,40,0.04)]',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className, children }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 py-4 border-b border-subtle', className)}>{children}</div>;
}

export function CardContent({ className, children }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)}>{children}</div>;
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', ...props }, ref) => {
    const variants: Record<string, string> = {
      primary: 'bg-[#6347F5] hover:bg-[#5235E8] text-white shadow-xs',
      secondary: 'bg-muted-surface hover:opacity-90 text-main border border-subtle',
      outline: 'border border-subtle bg-surface hover:bg-muted-surface text-main',
      ghost: 'bg-transparent hover:bg-muted-surface text-muted hover:text-main',
      danger: 'bg-rose-600 hover:bg-rose-500 text-white',
      success: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    };
    const sizes: Record<string, string> = {
      sm: 'h-8 px-3 text-xs rounded-xl',
      md: 'h-9 px-4 text-sm rounded-xl',
      lg: 'h-10 px-5 text-sm rounded-xl',
    };

    return (
      <button
        ref={ref}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none cursor-pointer',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full h-9 px-3 rounded-xl bg-surface border border-subtle text-sm text-main placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-[#6347F5]/30 focus:border-[#6347F5]',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full px-3 py-2 rounded-xl bg-surface border border-subtle text-sm text-main placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-[#6347F5]/30 focus:border-[#6347F5]',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'w-full h-9 px-3 rounded-xl bg-surface border border-subtle text-sm text-main focus:outline-none focus:ring-2 focus:ring-[#6347F5]/30 focus:border-[#6347F5]',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = 'Select';

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
      <div className={cn('w-full bg-surface border border-subtle rounded-2xl shadow-2xl overflow-hidden', maxWidth)}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-subtle">
          <h3 className="text-base font-semibold text-main">{title}</h3>
          <button
            onClick={onClose}
            className="text-muted hover:text-main text-sm px-2 py-1 rounded-lg hover:bg-muted-surface cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div className="p-5 max-h-[82vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
