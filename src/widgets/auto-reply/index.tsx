import React from 'react';
import type {HostAPI} from '../../../@types/globals';
import {mount} from '../common/theme-root';
import {App} from './app';
import './app.css';

const host = await YTApp.register() as HostAPI;

mount(<App host={host}/>);
