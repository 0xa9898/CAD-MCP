' Native sketch-driven sheet features inside SketchModel.
    Private Sub splineProfile(label As String, xy As Double())
        Dim b As Features.SketchSplineBuilder=work.Features.CreateSketchSplineBuilder(Nothing)
        Dim curve As Spline=Nothing
        Try
            b.Type=Features.StudioSplineBuilderEx.Types.ByPoles
            b.Degree=3
            For i As Integer=0 To xy.Length-1 Step 2
                Dim datum As Features.GeometricConstraintData=b.ConstraintManager.CreateGeometricConstraintData()
                datum.Point=work.Points.CreatePoint(pt(xy(i),xy(i+1)))
                b.ConstraintManager.Append(datum)
            Next
            b.Commit()
            curve=b.Curve
            If sk.GetAllGeometry().Length=0 Then addCurve(curve)
        Finally
            b.Destroy()
        End Try
        ' NX treats endpoints as vertices. Interior poles use zero-based
        ' indices. Coincident sketch points expose driving X/Y dimensions.
        seed=curve
        sk.Update()
        For i As Integer=0 To curve.PoleCount-1
            Dim c As Sketch.ConstraintGeometry=cg(curve,Sketch.ConstraintPointType.SplinePole)
            c.SplineDefiningPointIndex=i
            If i=0 Then c=cg(curve,Sketch.ConstraintPointType.StartVertex)
            If i=curve.PoleCount-1 Then c=cg(curve,Sketch.ConstraintPointType.EndVertex)
            Dim marker As Point=work.Points.CreatePoint(pt(xy(2*i),xy(2*i+1)))
            sk.AddGeometry(marker,Sketch.InferConstraintsOption.InferNoConstraints)
            sk.CreateCoincidentConstraint(c,cg(marker))
            If xy(2*i)=0 AndAlso xy(2*i+1)=0 Then
                sk.CreateFixedConstraint(cg(marker))
                Continue For
            End If
            If anchor Is Nothing Then
                anchor=work.Points.CreatePoint(pt(0,0))
                sk.AddGeometry(anchor,Sketch.InferConstraintsOption.InferNoConstraints)
                sk.CreateFixedConstraint(cg(anchor))
            End If
            Dim pos As Sketch.DimensionGeometry=dg(marker,Sketch.AssocType.StartPoint)
            Dim org As Sketch.DimensionGeometry=dg(anchor,Sketch.AssocType.StartPoint)
            Dim x As Double=xy(2*i), y As Double=xy(2*i+1)
            linear(org,pos,True,pt(x/2,-6-4*If(x<0,i,curve.PoleCount-1-i)),label & "_" & (i+1) & "_X","")
            linear(org,pos,False,pt(If(x<0,-1,1)*(Math.Abs(x)+9+4*i),y/2),label & "_" & (i+1) & "_Y","")
        Next
        sk.Update()
    End Sub
    Private profiles As New Dictionary(Of String,Section)
    Private shapes As New Dictionary(Of String,Body)

    Private Sub finishProfile(label As String)
        Dim sec As Section=sectionFromSketch()
        Dim pts() As Point3d=CType(seed,Spline).Get3DPoles()
        Dim last As Point3d=pts(pts.Length-1)
        Dim curve As ICurve=Nothing
        Dim start As Point3d, tangent As Vector3d
        sec.GetStartAndDirection(curve,start,tangent)
        ' Curve-feature rules may start at either end. Respect the input pole order.
        Dim firstDist As Double=(start.X-pts(0).X)^2+(start.Y-pts(0).Y)^2+(start.Z-pts(0).Z)^2
        Dim lastDist As Double=(start.X-last.X)^2+(start.Y-last.Y)^2+(start.Z-last.Z)^2
        If lastDist<firstDist Then sec.ReverseDirection()
        profiles.Add(label,sec)
        sk.Blank()
    End Sub

    Private Sub recordShape(label As String,f As Features.Feature)
        f.SetName(label)
        Dim bodies() As Body=CType(f,Features.BodyFeature).GetBodies()
        If bodies.Length<>1 Then Throw New Exception(label & ": expected one result body")
        shapes.Add(label,bodies(0))
        trace.WriteLine(label & " " & f.FeatureType & " parents=" & f.GetParents().Length)
    End Sub

    Private Sub loft(label As String,ids As String())
        Dim b As Features.ThroughCurvesBuilder=work.Features.CreateThroughCurvesBuilder(Nothing)
        Try
            b.BodyPreference=Features.ThroughCurvesBuilder.BodyPreferenceTypes.Sheet
            b.PreserveShape=True
            b.Alignment.AlignType=GeometricUtilities.AlignmentMethodBuilder.Type.Parameter
            b.PositionTolerance=0.001
            For Each id As String In ids
                b.SectionsList.Append(profiles(id))
            Next
            recordShape(label,b.CommitFeature())
        Finally
            b.Destroy()
        End Try
    End Sub

    Private Sub thicken(label As String,source As String,amount As Double)
        Dim b As Features.ThickenBuilder=work.Features.CreateThickenBuilder(Nothing)
        Try
            Dim rule As SelectionIntentRule=work.ScRuleFactory.CreateRuleFaceBody(shapes(source))
            b.FaceCollector.ReplaceRules(New SelectionIntentRule(){rule},False)
            b.ReverseDirection=amount<0
            b.FirstOffset.RightHandSide=Math.Abs(amount).ToString(CultureInfo.InvariantCulture)
            b.SecondOffset.RightHandSide="0"
            b.Tolerance=0.001
            recordShape(label,b.CommitFeature())
            dimension(b.FirstOffset,label & "_Wall","")
            shapes(source).Blank()
            body=shapes(label)
        Finally
            b.Destroy()
        End Try
    End Sub
    Private Sub meshSurface(label As String,rows As String(),crosses As String())
        Dim b As Features.ThroughCurveMeshBuilder=work.Features.CreateThroughCurveMeshBuilder(Nothing)
        Try
            b.BodyPreference=Features.ThroughCurveMeshBuilder.BodyPreferenceTypes.Sheet
            b.PositionTolerance=0.001
            b.IntersectionTolerance=0.01
            For Each id As String In rows
                b.PrimaryCurvesList.Append(profiles(id))
            Next
            For Each id As String In crosses
                b.CrossCurvesList.Append(profiles(id))
            Next
            recordShape(label,b.CommitFeature())
        Finally
            b.Destroy()
        End Try
    End Sub

    Private Sub sweepSurface(label As String,rows As String(),guides As String())
        Dim b As Features.SweptBuilder=work.Features.CreateSweptBuilder(Nothing)
        Try
            b.G0Tolerance=0.01
            b.G1Tolerance=0.5
            b.GuideRebuildData.RebuildType=GeometricUtilities.Rebuild.RebuildTypes.None
            b.SectionRebuildData.RebuildType=GeometricUtilities.Rebuild.RebuildTypes.None
            b.PreserveGuideShapeOption=True
            b.PreserveShapeOption=True
            b.BodyPreference.BodyType=GeometricUtilities.FeatureOptions.BodyStyle.Sheet
            For Each id As String In rows
                b.SectionList.Append(profiles(id))
            Next
            For Each id As String In guides
                b.GuideList.Append(profiles(id))
            Next
            recordShape(label,b.CommitFeature())
        Finally
            b.Destroy()
        End Try
    End Sub

    Private Sub joinSheets(label As String,ids As String())
        Dim b As Features.SewBuilder=work.Features.CreateSewBuilder(Nothing)
        Try
            b.Type=Features.SewBuilder.Types.Sheet
            b.Tolerance=0.001
            b.TargetBodies.Add(shapes(ids(0)))
            For i As Integer=1 To ids.Length-1
                b.ToolBodies.Add(shapes(ids(i)))
            Next
            Dim f As Features.Feature=b.CommitFeature()
            If b.GetUnsewnBodies().Length>0 Then Throw New Exception("Unsewn sheets")
            recordShape(label,f)
        Finally
            b.Destroy()
        End Try
    End Sub

    Private Function edgeNear(id As String,point As Point3d) As Edge
        Dim nearest As Edge=Nothing
        Dim score As Double=Double.MaxValue
        For Each edgeObj As Edge In shapes(id).GetEdges()
            Dim a,z As Point3d
            edgeObj.GetVertices(a,z)
            Dim d As Double=((a.X+z.X)/2-point.X)^2+((a.Y+z.Y)/2-point.Y)^2+((a.Z+z.Z)/2-point.Z)^2
            If d<score Then
                nearest=edgeObj
                score=d
            End If
        Next
        Return nearest
    End Function

    Private Sub bridge(label As String,a As String,pa As Point3d,z As String,pz As Point3d)
        Dim b As Features.BridgeSurfaceBuilder=work.Features.CreateBridgeSurfaceBuilder(Nothing)
        Try
            b.FirstEdgeSelection.Value=edgeNear(a,pa)
            b.SecondEdgeSelection.Value=edgeNear(z,pz)
            b.FirstEdgeContinuity.ContinuityType=GeometricUtilities.Continuity.ContinuityTypes.G1
            b.SecondEdgeContinuity.ContinuityType=GeometricUtilities.Continuity.ContinuityTypes.G1
            recordShape(label,b.CommitFeature())
        Finally
            b.Destroy()
        End Try
    End Sub

    Private Sub trimSurface(label As String,target As String,boundary As String,pointOnSheet As Point3d,vector As Vector3d)
        Dim b As Features.TrimSheetBuilder=work.Features.CreateTrimsheetBuilder(Nothing)
        Try
            b.TargetBodies.Add(shapes(target))
            b.BoundaryObjects.Add(profiles(boundary))
            b.ProjectionDirection.ProjectDirectionMethod=GeometricUtilities.ProjectionOptions.DirectionType.Vector
            b.ProjectionDirection.ProjectVector=work.Directions.CreateDirection(pointOnSheet,vector,updateMode)
            b.KeepDiscardMethod=Features.TrimSheetBuilder.KeepDiscardOption.Keep
            Dim keep As Point=work.Points.CreatePoint(pointOnSheet)
            b.Regions.Append(work.CreateRegionPoint(keep,shapes(target)))
            recordShape(label,b.CommitFeature())
            keep.Blank()
        Finally
            b.Destroy()
        End Try
    End Sub
