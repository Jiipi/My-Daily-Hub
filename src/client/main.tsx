import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@/styles/globals.css';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ThemeProvider } from '@/app/providers/ThemeProvider';
import { AuthProvider } from '@/app/providers/AuthProvider';
import { FocusTimerProvider } from '@/app/providers/FocusTimerProvider';
import { QueryProvider } from '@/app/providers/QueryProvider';
import { NhipApp } from '@/app/NhipApp';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <QueryProvider>
            <FocusTimerProvider>
              <TooltipProvider>
                <NhipApp />
              </TooltipProvider>
            </FocusTimerProvider>
          </QueryProvider>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  </React.StrictMode>
);
