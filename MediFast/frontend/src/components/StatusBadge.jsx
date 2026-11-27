import React from "react";
import { STATUS_LABEL, statusTone, RX_LABEL, rxTone } from "../utils/format";

export const StatusBadge = ({ status }) => (
  <span className={`badge badge-${statusTone(status)}`}>{STATUS_LABEL[status] || status}</span>
);

export const RxBadge = ({ status }) => (
  <span className={`badge badge-${rxTone(status)}`}>{RX_LABEL[status] || status}</span>
);
