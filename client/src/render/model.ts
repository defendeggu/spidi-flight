import type { AircraftSpec } from '@spidi-flight/shared';
import { AircraftModel } from './aircraftModel';
import { HelicopterModel } from './helicopter';

export type Model = AircraftModel | HelicopterModel;

/** The picture of an aircraft; `livery`: index in LIVERIES. */
export const createModel = (spec: AircraftSpec, livery = 0): Model => (spec.rotor ? new HelicopterModel(spec) : new AircraftModel(spec, livery));
