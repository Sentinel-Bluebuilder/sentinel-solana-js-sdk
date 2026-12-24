'use client';

// T8/bundle-next: the check starts in the browser, not while Next writes the page.
import { createElement, useEffect } from 'react';

export default function Page() {
  useEffect(() => {
    void import('../page.mjs');
  }, []);
  return createElement('p', null, 'Next');
}
