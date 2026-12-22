// Copyright 2022 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license, please see LICENSE.md in the
// project root for license information or contact permission@sei.cmu.edu for full terms.

import { ScoringModelStore } from './scoring-model.store';
import { ScoringModelQuery } from './scoring-model.query';
import { Injectable, inject } from '@angular/core';
import { UntypedFormControl } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { Router, ActivatedRoute } from '@angular/router';
import {
  ScoringModel,
  ScoringModelService,
  UpdateScoringModelRequest,
  CreateScoringModelRequest,
} from 'src/app/generated/cite.api';
import { concatMap, map, switchMap, take, tap } from 'rxjs/operators';
import { BehaviorSubject, Observable, combineLatest, of, Subject } from 'rxjs';
import { HttpEventType, HttpResponse } from '@angular/common/http';
import { PermissionDataService } from '../permission/permission-data.service';

@Injectable({
  providedIn: 'root',
})
export class ScoringModelDataService {
  private scoringModelStore = inject(ScoringModelStore);
  private scoringModelQuery = inject(ScoringModelQuery);
  private scoringModelService = inject(ScoringModelService);
  private permissionDataService = inject(PermissionDataService);
  private router = inject(Router);
  private activatedRoute = inject(ActivatedRoute);

  readonly scoringModelList: Observable<ScoringModel[]>;
  readonly selected: Observable<ScoringModel>;
  readonly filterControl = new UntypedFormControl();
  private filterTerm: Observable<string>;
  private sortColumn: Observable<string>;
  private sortIsAscending: Observable<boolean>;
  private _pageEvent: PageEvent = { length: 0, pageIndex: 0, pageSize: 10 };
  readonly pageEvent = new BehaviorSubject<PageEvent>(this._pageEvent);
  private pageSize: Observable<number>;
  private pageIndex: Observable<number>;
  public uploadProgress = new Subject<number>();

  constructor() {
    const activatedRoute = this.activatedRoute;

    this.filterTerm = activatedRoute.queryParamMap.pipe(
      map((params) => params.get('modelterm') || ''),
    );
    this.filterControl.valueChanges.subscribe((term) => {
      this.router.navigate([], {
        queryParams: { modelterm: term },
        queryParamsHandling: 'merge',
      });
    });
    this.sortColumn = activatedRoute.queryParamMap.pipe(
      map((params) => params.get('sorton') || 'description'),
    );
    this.sortIsAscending = activatedRoute.queryParamMap.pipe(
      map((params) => (params.get('sortdir') || 'asc') === 'asc'),
    );
    this.pageSize = activatedRoute.queryParamMap.pipe(
      map((params) => parseInt(params.get('pagesize') || '20', 10)),
    );
    this.pageIndex = activatedRoute.queryParamMap.pipe(
      map((params) => parseInt(params.get('pageindex') || '0', 10)),
    );
    this.scoringModelList = combineLatest([
      this.scoringModelQuery.selectAll(),
      this.filterTerm,
      this.sortColumn,
      this.sortIsAscending,
      this.pageSize,
      this.pageIndex,
    ]).pipe(
      map(
        ([
          items,
          filterTerm,
          sortColumn,
          sortIsAscending,
          pageSize,
          pageIndex,
        ]) =>
          items
            ? (items as ScoringModel[])
                .sort((a: ScoringModel, b: ScoringModel) =>
                  this.sortScoringModels(a, b, sortColumn, sortIsAscending),
                )
                .filter(
                  (scoringModel) =>
                    ('' + scoringModel.description)
                      .toLowerCase()
                      .includes(filterTerm.toLowerCase()) ||
                    scoringModel.id
                      .toLowerCase()
                      .includes(filterTerm.toLowerCase()) ||
                    scoringModel.status
                      .toLowerCase()
                      .includes(filterTerm.toLowerCase()),
                )
            : [],
      ),
    );
  }

  private sortScoringModels(
    a: ScoringModel,
    b: ScoringModel,
    column: string,
    isAsc: boolean,
  ) {
    switch (column) {
      case 'description':
        return (
          (a.description.toLowerCase() < b.description.toLowerCase() ? -1 : 1) *
          (isAsc ? 1 : -1)
        );
      case 'status':
        return (
          (a.status.toLowerCase() < b.status.toLowerCase() ? -1 : 1) *
          (isAsc ? 1 : -1)
        );
      default:
        return 0;
    }
  }

  load() {
    this.scoringModelStore.setLoading(true);
    this.scoringModelService
      .getScoringModels()
      .pipe(
        tap(() => {
          this.scoringModelStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe(
        (scoringModels) => {
          this.scoringModelStore.set(scoringModels);
        },
        (error) => {
          this.scoringModelStore.set([]);
        },
      );
  }

  loadById(id: string) {
    this.scoringModelStore.setLoading(true);
    return this.scoringModelService
      .getScoringModel(id)
      .pipe(
        tap(() => {
          this.scoringModelStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe((s) => {
        this.scoringModelStore.upsert(s.id, { ...s });
        this.setActive(id);
      });
  }

  /** Fetches one scoring model into the store without making it active; the caller subscribes. */
  refreshById(id: string): Observable<ScoringModel> {
    return this.scoringModelService.getScoringModel(id).pipe(
      take(1),
      tap((s) => this.scoringModelStore.upsert(s.id, { ...s })),
    );
  }

  unload() {
    this.scoringModelStore.set([]);
    this.setActive('');
  }

  add(scoringModel: ScoringModel) {
    this.scoringModelStore.setLoading(true);
    this.scoringModelService
      .createScoringModel({
        id: scoringModel.id,
        description: scoringModel.description,
        calculationEquation: scoringModel.calculationEquation,
        status: scoringModel.status,
        hideScoresOnScoreSheet: scoringModel.hideScoresOnScoreSheet,
        displayCommentTextBoxes: scoringModel.displayCommentTextBoxes,
        displayScoringModelByMoveNumber:
          scoringModel.displayScoringModelByMoveNumber,
        showPastSituationDescriptions:
          scoringModel.showPastSituationDescriptions,
        useSubmit: scoringModel.useSubmit,
        useUserScore: scoringModel.useUserScore,
        useTeamScore: scoringModel.useTeamScore,
        useTeamAverageScore: scoringModel.useTeamAverageScore,
        useTypeAverageScore: scoringModel.useTypeAverageScore,
        useOfficialScore: scoringModel.useOfficialScore,
        rightSideDisplay: scoringModel.rightSideDisplay,
        rightSideHtmlBlock: scoringModel.rightSideHtmlBlock,
        rightSideEmbeddedUrl: scoringModel.rightSideEmbeddedUrl,
        severityLevels: scoringModel.severityLevels,
        // a model made here starts empty; its categories are added through their own endpoint
        scoringCategories: [],
      } satisfies Required<CreateScoringModelRequest>)
      .pipe(
        switchMap((s) =>
          this.permissionDataService.emitAfterLoading(
            s,
            this.permissionDataService.loadScoringModelPermissions(),
          ),
        ),
        tap(() => {
          this.scoringModelStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe((s) => {
        this.scoringModelStore.add(s);
        this.setActive(s.id);
      });
  }

  copy(id: string) {
    this.scoringModelStore.setLoading(true);
    this.scoringModelService
      .copyScoringModel(id)
      .pipe(
        switchMap((s) =>
          this.permissionDataService.emitAfterLoading(
            s,
            this.permissionDataService.loadScoringModelPermissions(),
          ),
        ),
        tap(() => {
          this.scoringModelStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe(
        (s) => {
          this.scoringModelStore.add(s);
        },
        (error) => {
          this.scoringModelStore.setLoading(false);
        },
      );
  }

  updateScoringModel(scoringModel: ScoringModel) {
    this.scoringModelStore.setLoading(true);
    this.scoringModelService
      .updateScoringModel(scoringModel.id, {
        description: scoringModel.description,
        calculationEquation: scoringModel.calculationEquation,
        status: scoringModel.status,
        hideScoresOnScoreSheet: scoringModel.hideScoresOnScoreSheet,
        displayCommentTextBoxes: scoringModel.displayCommentTextBoxes,
        displayScoringModelByMoveNumber:
          scoringModel.displayScoringModelByMoveNumber,
        showPastSituationDescriptions:
          scoringModel.showPastSituationDescriptions,
        useSubmit: scoringModel.useSubmit,
        useUserScore: scoringModel.useUserScore,
        useTeamScore: scoringModel.useTeamScore,
        useTeamAverageScore: scoringModel.useTeamAverageScore,
        useTypeAverageScore: scoringModel.useTypeAverageScore,
        useOfficialScore: scoringModel.useOfficialScore,
        rightSideDisplay: scoringModel.rightSideDisplay,
        rightSideHtmlBlock: scoringModel.rightSideHtmlBlock,
        rightSideEmbeddedUrl: scoringModel.rightSideEmbeddedUrl,
        severityLevels: scoringModel.severityLevels,
      } satisfies Required<UpdateScoringModelRequest>)
      .pipe(
        tap(() => {
          this.scoringModelStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe((n) => {
        this.updateStore(n);
      });
  }

  delete(id: string) {
    this.scoringModelService
      .deleteScoringModel(id)
      .pipe(take(1))
      .subscribe((r) => {
        this.deleteFromStore(id);
        this.setActive('');
      });
  }

  downloadJson(id: string) {
    return this.scoringModelService.downloadJson(id);
  }

  uploadJson(file: File, observe: 'events', reportProgress: boolean) {
    this.scoringModelStore.setLoading(true);
    this.scoringModelService
      .uploadJsonFiles(file, observe, reportProgress)
      .pipe(
        concatMap((event) =>
          event instanceof HttpResponse
            ? this.permissionDataService.emitAfterLoading(
                event,
                this.permissionDataService.loadScoringModelPermissions(),
              )
            : of(event),
        ),
      )
      .subscribe(
        (event) => {
          if (event.type === HttpEventType.UploadProgress) {
            const uploadProgress = Math.round(
              (100 * event.loaded) / event.total,
            );
            this.uploadProgress.next(uploadProgress);
          } else if (event instanceof HttpResponse) {
            this.uploadProgress.next(0);
            this.scoringModelStore.setLoading(false);
            if (event.status === 200) {
              const scoringModel = event.body;
              this.scoringModelStore.upsert(scoringModel.id, scoringModel);
            }
          }
        },
        (error) => {
          this.scoringModelStore.setLoading(false);
          this.uploadProgress.next(0);
        },
      );
  }

  setActive(id: string) {
    this.scoringModelStore.setActive(id);
    // this.router.navigate([], {
    //   queryParams: { scoringModelId: id },
    //   queryParamsHandling: 'merge',
    // });
  }

  setPageEvent(pageEvent: PageEvent) {
    this.scoringModelStore.update({ pageEvent: pageEvent });
  }

  updateStore(scoringModel: ScoringModel) {
    this.scoringModelStore.upsert(scoringModel.id, scoringModel);
  }

  deleteFromStore(id: string) {
    this.scoringModelStore.remove(id);
  }
}
