-- Finanzas: cuotas. Un movimiento puede ser la cuota N de un plan de M cuotas
-- (M puede no saberse). Un plan son los movimientos con cuota del mismo
-- concepto (categoria) y tipo; una cuota 1 nueva empieza otro plan.
ALTER TABLE finanzas_movimientos ADD COLUMN cuota INTEGER CHECK (cuota IS NULL OR cuota >= 1);
ALTER TABLE finanzas_movimientos ADD COLUMN cuotas INTEGER CHECK (cuotas IS NULL OR (cuota IS NOT NULL AND cuotas >= cuota));

CREATE INDEX finanzas_movimientos_cuotas ON finanzas_movimientos (tipo, categoria, fecha) WHERE cuota IS NOT NULL;
