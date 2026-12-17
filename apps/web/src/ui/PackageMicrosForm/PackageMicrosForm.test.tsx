import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { PackageMicrosForm } from './PackageMicrosForm';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const type = (name: RegExp, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), {
    target: { value },
  });

describe('PackageMicrosForm', () => {
  it('offline: no photo, typed values save per 100, salt as sodium', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const onSave = vi.fn();
    render(
      <I18nProvider>
        <PackageMicrosForm
          product="Yogurt · 140 g"
          unit="g"
          grams={140}
          read={() => Promise.resolve(null)}
          onSave={onSave}
          onBack={() => {}}
        />
      </I18nProvider>,
    );
    const shoot = await screen.findByRole('button', {
      name: 'Photograph the table',
    });
    expect((shoot as HTMLButtonElement).disabled).toBe(true);
    screen.getByText(/Reading a photo needs a connection/);
    type(/^Vitamin C/, '12,5');
    // The unit sits outside the field (OCT-1118) but stays in its name.
    screen.getByRole('textbox', { name: /^Vitamin C, mg, / });
    fireEvent.click(screen.getByRole('button', { name: 'Unit: mg. Change' }));
    type(/^Sodium \(salt\), g salt, /, '1');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({ vitCMg: 12.5, sodiumMg: 400 });
  });

  it('a failed read warns; a declined AI consent leaves the form as it was', async () => {
    for (const [result, banner] of [
      [null, true],
      [undefined, false],
    ] as const) {
      render(
        <I18nProvider>
          <PackageMicrosForm
            product="Yogurt · 140 g"
            unit="g"
            grams={140}
            read={() => Promise.resolve(result)}
            onSave={() => {}}
            onBack={() => {}}
          />
        </I18nProvider>,
      );
      fireEvent.change(await screen.findByTestId('pack-photo'), {
        target: { files: [new File(['x'], 'table.jpg')] },
      });
      await new Promise((r) => setTimeout(r, 0));
      expect(!!screen.queryByText(/Couldn’t read the table/)).toBe(banner);
      cleanup();
    }
  });

  it('per serving: values become per 100; above the cap the field errs and Save waits', async () => {
    const onSave = vi.fn();
    render(
      <I18nProvider>
        <PackageMicrosForm
          product="Yogurt · 140 g"
          unit="g"
          grams={250}
          onSave={onSave}
          onBack={() => {}}
        />
      </I18nProvider>,
    );
    fireEvent.click(await screen.findByRole('radio', { name: 'Per serving' }));
    type(/^Iron/, '300');
    expect(screen.getByRole('alert').textContent).toMatch(/at most 250.mg/);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByRole('textbox', { name: /^Iron/ }),
    );
    type(/^Iron/, '5');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({ ironMg: 2 });
  });

  it('an empty form just goes back', async () => {
    const onSave = vi.fn();
    const onBack = vi.fn();
    render(
      <I18nProvider>
        <PackageMicrosForm
          product="Yogurt"
          unit="g"
          grams={100}
          onSave={onSave}
          onBack={onBack}
        />
      </I18nProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(onBack).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('a read photo fills the read fields for its serving', async () => {
    const onSave = vi.fn();
    render(
      <I18nProvider>
        <PackageMicrosForm
          product="Yogurt"
          unit="g"
          grams={100}
          read={() =>
            Promise.resolve({
              grams: 200,
              micros: { calciumMg: 240, label: ['calciumMg'] },
            })
          }
          onSave={onSave}
          onBack={() => {}}
        />
      </I18nProvider>,
    );
    await screen.findByRole('button', { name: 'Photograph the table' });
    fireEvent.change(screen.getByTestId('pack-photo'), {
      target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] },
    });
    await screen.findByText(/Read from the package: 1 of 8/);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({ calciumMg: 120 });
  });
});
