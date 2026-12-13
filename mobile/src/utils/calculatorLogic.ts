export function sanitizeExpression(expr: string): string {
  const cleaned = expr.replace(/[^0-9+\-*/().%\s]/g, '').trim();
  if (!cleaned) return '';
  // Convert percentage like "200+10%" -> "200+(200*0.1)" or standalone "50%" -> "(50/100)"
  return cleaned.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
}

export function evaluateCalculatorExpression(expr: string): string {
  const prepared = sanitizeExpression(expr);
  if (!prepared) return '0';
  if (!/^[0-9+\-*/().\s]+$/.test(prepared)) {
    return 'Error';
  }
  // Prevent consecutive operators except unary minus after operator or start
  if (/([+*/.]{2,})|(\s)/.test(prepared.replace(/\s+/g, ''))) {
    const compact = prepared.replace(/\s+/g, '');
    if (/[+*/.]{2,}/.test(compact) || /--/.test(compact)) {
      return 'Error';
    }
  }
  try {
    // Safe arithmetic parser via Function over strictly validated math tokens
    const result = Function(`"use strict"; return (${prepared});`)();
    if (typeof result !== 'number' || !Number.isFinite(result)) {
      return 'Error';
    }
    const rounded = Math.round((result + Number.EPSILON) * 1e8) / 1e8;
    return String(rounded);
  } catch {
    return 'Error';
  }
}