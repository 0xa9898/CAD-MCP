' NX 10 native sketch history. Appended to model.vb for sketch jobs.
Module SketchModel
    Private work As Part
    Private sk As Sketch
    Private u, v, normal As Vector3d
    Private anchor As Point
    Private seed As Curve
    Private frame As Features.Feature
    Private body As Body
    Private trace As StreamWriter
    Private Const updateMode As SmartObject.UpdateOption = SmartObject.UpdateOption.WithinModeling

    Private offset As Double
    Private Function pt(x As Double,y As Double) As Point3d
        Return New Point3d(x*u.X+y*v.X+offset*normal.X,x*u.Y+y*v.Y+offset*normal.Y,x*u.Z+y*v.Z+offset*normal.Z)
    End Function

    Private Sub beginProfile(label As String, planeName As String,Optional distance As Double=0)
        trace.WriteLine("Creating " & label & " on " & planeName)
        offset=0
        Select Case planeName
        Case "XY"
            u=New Vector3d(1,0,0)
            v=New Vector3d(0,1,0)
            normal=New Vector3d(0,0,1)
        Case "XZ"
            u=New Vector3d(1,0,0)
            v=New Vector3d(0,0,1)
            normal=New Vector3d(0,-1,0)
        Case "YZ"
            u=New Vector3d(0,1,0)
            v=New Vector3d(0,0,1)
            normal=New Vector3d(1,0,0)
        End Select
        If frame Is Nothing Then
            Dim db As Features.DatumCsysBuilder=work.Features.CreateDatumCsysBuilder(Nothing)
            Dim xf As Xform=work.Xforms.CreateXform(pt(0,0),New Vector3d(1,0,0),New Vector3d(0,1,0),updateMode,1.0)
            db.Csys=work.CoordinateSystems.CreateCoordinateSystem(xf,updateMode)
            frame=db.CommitFeature()
            db.Destroy()
        End If
        Dim plane As DatumPlane=Nothing
        Dim axis As DatumAxis=Nothing
        Dim flip As Boolean=False
        For Each entity As NXObject In frame.GetEntities()
            If TypeOf entity Is DatumPlane Then
                Dim dp As DatumPlane=CType(entity,DatumPlane)
                Dim n As Vector3d=dp.Normal
                Dim dot As Double=n.X*normal.X+n.Y*normal.Y+n.Z*normal.Z
                If Math.Abs(dot)>0.99 Then
                    plane=dp
                    flip=dot<0
                End If
            ElseIf TypeOf entity Is DatumAxis Then
                Dim da As DatumAxis=CType(entity,DatumAxis)
                If da.Direction.X*u.X+da.Direction.Y*u.Y+da.Direction.Z*u.Z>0.99 Then axis=da
            End If
            If TypeOf entity Is DisplayableObject Then CType(entity,DisplayableObject).Blank()
        Next
        If plane Is Nothing OrElse axis Is Nothing Then Throw New Exception("Missing datum")
        If distance<>0 Then
            Dim db As Features.DatumPlaneBuilder=work.Features.CreateDatumPlaneBuilder(Nothing)
            Try
                Dim pl As Plane=db.GetPlane()
                pl.SetMethod(PlaneTypes.MethodType.Distance)
                pl.SetGeometry(New NXObject(){plane})
                pl.SetFlip(False)
                pl.SetExpression(distance.ToString(CultureInfo.InvariantCulture))
                pl.Evaluate()
                Dim dp As Features.DatumPlaneFeature=CType(db.CommitFeature(),Features.DatumPlaneFeature)
                dp.SetName("PL_" & label)
                dimension(pl.Expression,label & "_Offset","")
                plane=dp.DatumPlane
                plane.Blank()
                Dim n As Vector3d=plane.Normal
                flip=n.X*normal.X+n.Y*normal.Y+n.Z*normal.Z<0
            Finally
                db.Destroy()
            End Try
        End If
        offset=If(planeName="XZ",-distance,distance)
        sk=work.Sketches.CreateSketch("SK_" & label,plane,axis,u,AxisOrientation.Horizontal,Sense.Forward,If(flip,PlaneNormalOrientation.Inward,PlaneNormalOrientation.Outward))
        sk.Activate(Sketch.ViewReorient.False)
        sk.Feature.SetName("SK_" & label)
        sk.Preferences.ContinuousAutoDimensioningSetting=False
        seed=Nothing
        anchor=Nothing
    End Sub

    Private Function cg(obj As NXObject,Optional kind As Sketch.ConstraintPointType=Sketch.ConstraintPointType.None) As Sketch.ConstraintGeometry
        Dim g As New Sketch.ConstraintGeometry()
        g.Geometry=obj
        g.PointType=kind
        Return g
    End Function

    Private Function dg(obj As NXObject,kind As Sketch.AssocType) As Sketch.DimensionGeometry
        Dim g As New Sketch.DimensionGeometry()
        g.Geometry=obj
        g.AssocType=kind
        Return g
    End Function

    Private Sub dimension(e As Expression,label As String,formula As String)
        work.Expressions.Rename(e,"dim_" & label)
        If formula<>"" Then e.RightHandSide=formula
        trace.WriteLine(e.Name & "=" & e.RightHandSide)
    End Sub

    Private Sub linear(a As Sketch.DimensionGeometry,b As Sketch.DimensionGeometry,horizontal As Boolean,pos As Point3d,label As String,formula As String)
        Dim kind As Sketch.ConstraintType=If(horizontal,Sketch.ConstraintType.HorizontalDim,Sketch.ConstraintType.VerticalDim)
        Dim d As SketchDimensionalConstraint=sk.CreateDimension(kind,a,b,pos,Nothing,Sketch.DimensionOption.CreateAsDriving)
        dimension(d.AssociatedExpression,label,formula)
    End Sub

    Private Sub locate(obj As NXObject,isArc As Boolean,x As Double,y As Double,label As String,fx As String,fy As String)
        Dim pointType As Sketch.ConstraintPointType=If(isArc,Sketch.ConstraintPointType.ArcCenter,Sketch.ConstraintPointType.StartVertex)
        If x=0 AndAlso y=0 AndAlso fx="" AndAlso fy="" Then
            sk.CreateFixedConstraint(cg(obj,pointType))
            Return
        End If
        If anchor Is Nothing Then
            anchor=work.Points.CreatePoint(pt(0,0))
            sk.AddGeometry(anchor,Sketch.InferConstraintsOption.InferNoConstraints)
            sk.CreateFixedConstraint(cg(anchor))
        End If
        Dim originDim As Sketch.DimensionGeometry=dg(anchor,Sketch.AssocType.StartPoint)
        Dim position As Sketch.DimensionGeometry=dg(obj,If(isArc,Sketch.AssocType.ArcCenter,Sketch.AssocType.StartPoint))
        linear(originDim,position,True,pt(x/2,y+8),label & "_X",fx)
        linear(originDim,position,False,pt(x+8,y/2),label & "_Y",fy)
    End Sub

    Private Sub addCurve(c As Curve)
        sk.AddGeometry(c,Sketch.InferConstraintsOption.InferNoConstraints)
        If seed Is Nothing Then seed=c
    End Sub

    Private Sub rectangle(label As String,x As Double,y As Double,w As Double,h As Double,fx As String,fy As String,fw As String,fh As String)
        Dim corners As Point3d()={pt(x,y),pt(x+w,y),pt(x+w,y+h),pt(x,y+h)}
        Dim edges(3) As Line
        For i As Integer=0 To 3
            edges(i)=work.Curves.CreateLine(corners(i),corners((i+1) Mod 4))
            addCurve(edges(i))
            If i Mod 2=0 Then
                sk.CreateHorizontalConstraint(cg(edges(i)))
            Else
                sk.CreateVerticalConstraint(cg(edges(i)))
            End If
        Next
        For i As Integer=0 To 3
            sk.CreateCoincidentConstraint(cg(edges(i),Sketch.ConstraintPointType.EndVertex),cg(edges((i+1) Mod 4),Sketch.ConstraintPointType.StartVertex))
        Next
        locate(edges(0),False,x,y,label,fx,fy)
        linear(dg(edges(0),Sketch.AssocType.StartPoint),dg(edges(0),Sketch.AssocType.EndPoint),True,pt(x+w/2,y-10),label & "_W",fw)
        linear(dg(edges(1),Sketch.AssocType.StartPoint),dg(edges(1),Sketch.AssocType.EndPoint),False,pt(x+w+10,y+h/2),label & "_H",fh)
    End Sub

    Private Sub polygon(label As String,xy As Double())
        Dim count As Integer=xy.Length\2
        Dim edges(count-1) As Line
        For i As Integer=0 To count-1
            Dim j As Integer=(i+1) Mod count
            edges(i)=work.Curves.CreateLine(pt(xy(i*2),xy(i*2+1)),pt(xy(j*2),xy(j*2+1)))
            addCurve(edges(i))
        Next
        For i As Integer=0 To count-1
            sk.CreateCoincidentConstraint(cg(edges(i),Sketch.ConstraintPointType.EndVertex),cg(edges((i+1) Mod count),Sketch.ConstraintPointType.StartVertex))
            locate(edges(i),False,xy(i*2),xy(i*2+1),label & "_" & (i+1),"","")
        Next
    End Sub

    Private Sub circle(label As String,x As Double,y As Double,diam As Double,fx As String,fy As String,fd As String)
        Dim arc As Arc=work.Curves.CreateArc(pt(x,y),u,v,diam/2,0,Math.PI*2)
        addCurve(arc)
        locate(arc,True,x,y,label,fx,fy)
        Dim d As SketchDimensionalConstraint=sk.CreateDiameterDimension(dg(arc,Sketch.AssocType.Tangency),pt(x+diam,y+diam),Nothing,Sketch.DimensionOption.CreateAsDriving)
        dimension(d.AssociatedExpression,label & "_D",fd)
    End Sub

    Private Function sectionFromSketch() As Section
        sk.Update()
        Dim dof As Integer
        Dim state As Sketch.Status=sk.GetStatus(dof)
        trace.WriteLine(sk.Name & " " & state.ToString() & " dof=" & dof)
        If state<>Sketch.Status.WellConstrained Then Throw New Exception(sk.Name & ": " & state.ToString())
        sk.Deactivate(Sketch.ViewReorient.False,Sketch.UpdateLevel.Model)
        Dim sec As Section=work.Sections.CreateSection(0.0095,0.01,0.5)
        sec.SetAllowedEntityTypes(Section.AllowTypes.OnlyCurves)
        Dim rule As SelectionIntentRule=work.ScRuleFactory.CreateRuleCurveFeature(New Features.Feature(){sk.Feature})
        sec.AddToSection(New SelectionIntentRule(){rule},seed,Nothing,Nothing,pt(0,0),Section.Mode.Create,False)
        Return sec
    End Function

    Private Sub booleanMode(operation As GeometricUtilities.BooleanOperation,op As String)
        If op="new" Then Return
        operation.Type=If(op="cut",GeometricUtilities.BooleanOperation.BooleanType.Subtract,GeometricUtilities.BooleanOperation.BooleanType.Unite)
        operation.SetTargetBodies(New Body(){body})
    End Sub

    Private Sub revolve(label As String, op As String, axisName As String, angle As String)
        Dim sec As Section=sectionFromSketch()
        Dim b As Features.RevolveBuilder=work.Features.CreateRevolveBuilder(Nothing)
        Try
            b.Section=sec
            Dim axisOrigin As Point=work.Points.CreatePoint(pt(0,0))
            Dim axisDirection As Direction=work.Directions.CreateDirection(pt(0,0),If(axisName="U",u,v),updateMode)
            b.Axis=work.Axes.CreateAxis(axisOrigin,axisDirection,updateMode)
            b.Tolerance=0.001
            b.Limits.StartExtend.Value.RightHandSide="0"
            b.Limits.EndExtend.Value.RightHandSide=angle
            booleanMode(b.BooleanOperation,op)
            Dim f As Features.Revolve=CType(b.CommitFeature(),Features.Revolve)
            f.SetName(label)
            body=f.GetBodies()(0)
            trace.WriteLine(label & " " & f.FeatureType & " parents=" & f.GetParents().Length)
            dimension(b.Limits.EndExtend.Value,label & "_Angle","")
            sk.Blank()
        Finally
            b.Destroy()
        End Try
    End Sub

    Private Sub extrude(label As String, op As String, startValue As String,endValue As String)
        Dim sec As Section=sectionFromSketch()
        Dim b As Features.ExtrudeBuilder=work.Features.CreateExtrudeBuilder(Nothing)
        Try
            b.Section=sec
            b.Direction=work.Directions.CreateDirection(sk,Sense.Forward,updateMode)
            b.Limits.StartExtend.Value.RightHandSide=startValue
            b.Limits.EndExtend.Value.RightHandSide=endValue
            booleanMode(b.BooleanOperation,op)
            Dim f As Features.Extrude=CType(b.CommitFeature(),Features.Extrude)
            f.SetName(label)
            body=f.GetBodies()(0)
            trace.WriteLine(label & " " & f.FeatureType & " parents=" & f.GetParents().Length)
            dimension(b.Limits.StartExtend.Value,label & "_Start","")
            dimension(b.Limits.EndExtend.Value,label & "_End","")
            sk.Blank()
        Finally
            b.Destroy()
        End Try
    End Sub

    Private Sub change(label As String,rhs As String)
        Dim expr As Expression=CType(work.Expressions.FindObject("dim_" & label),Expression)
        Dim oldValue As Double
        If Not Double.TryParse(expr.RightHandSide,NumberStyles.Float,CultureInfo.InvariantCulture,oldValue) Then
            Throw New Exception(expr.Name & " is driven by " & expr.RightHandSide & ". Edit its source dimension.")
        End If
        work.Expressions.Edit(expr,rhs)
    End Sub

    ' SURFACE METHODS

    Private Sub verify()
        Dim isSurfaceModel As Boolean=False
        For Each feat As Features.Feature In work.Features
            Dim errors As String()=feat.GetFeatureErrorMessages()
            If errors.Length>0 Then Throw New Exception(feat.Name & ": " & String.Join(", ",errors))
            If TypeOf feat Is Features.SketchFeature Then
                Dim profile As Sketch=CType(feat,Features.SketchFeature).Sketch
                Dim dof As Integer
                Dim state As Sketch.Status=profile.GetStatus(dof)
                trace.WriteLine("Sketch " & profile.Name & " " & state.ToString() & " dof=" & dof)
                For Each geom As NXObject In profile.GetAllGeometry()
                    If TypeOf geom Is Spline Then
                        isSurfaceModel=True
                        Dim poles() As Point3d=CType(geom,Spline).Get3DPoles()
                        For index As Integer=0 To poles.Length-1
                            Dim p As Point3d=poles(index)
                            trace.WriteLine(String.Format(CultureInfo.InvariantCulture,"Pole {0} {1} {2:F5} {3:F5} {4:F5}",profile.Name,index+1,p.X,p.Y,p.Z))
                        Next
                    ElseIf TypeOf geom Is Arc Then
                        Dim a As Arc=CType(geom,Arc)
                        trace.WriteLine(String.Format(CultureInfo.InvariantCulture,"Circle {0} {1} {2} D={3}",a.CenterPoint.X,a.CenterPoint.Y,a.CenterPoint.Z,2*a.Radius))
                    End If
                Next
            ElseIf TypeOf feat Is Features.BodyFeature OrElse TypeOf feat Is Features.DatumPlaneFeature Then
                trace.WriteLine("Feature " & feat.Name & " " & feat.GetType().Name & " parents=" & feat.GetParents().Length)
            End If
        Next
        For Each expr As Expression In work.Expressions
            If expr.Name.StartsWith("dim_") Then trace.WriteLine("Expression " & expr.Name & "=" & expr.RightHandSide & " value=" & expr.Value.ToString(CultureInfo.InvariantCulture))
        Next
        Dim solids As Integer=0, sheets As Integer=0
        For Each item As Body In work.Bodies
            If item.IsBlanked Then Continue For
            If item.IsSolidBody Then
                solids+=1
            Else
                sheets+=1
            End If
            Dim faults As Integer
            Dim codes() As Integer=Nothing
            Dim owners() As Tag=Nothing
            Dim modl As UFModl=UFSession.GetUFSession().Modl
            modl.AskBodyConsistency(item.Tag,faults,codes,owners)
            If faults>0 Then Throw New Exception("Geometry consistency fault " & codes(0))
            Dim lower(2),directions(2,2),size(2) As Double
            modl.AskBoundingBoxExact(item.Tag,Tag.Null,lower,directions,size)
            trace.WriteLine(String.Format(CultureInfo.InvariantCulture,"Envelope {0:F5} {1:F5} {2:F5}",size(0),size(1),size(2)))
        Next
        If Not isSurfaceModel AndAlso (solids<>1 OrElse sheets<>0) Then Throw New Exception("Expected one solid")
        If solids+sheets=0 Then Throw New Exception("No visible output")
        trace.WriteLine("Visible " & solids & " " & sheets)
        If sheets>0 Then Environment.SetEnvironmentVariable("MCP_SHEETS","1")
    End Sub

    Public Sub Build(p As Part,folder As String)
        work=p
        Dim nx As Session=Session.GetSession()
        Dim mark As Session.UndoMarkId=nx.SetUndoMark(Session.MarkVisibility.Invisible,"Parametric features")
        Using log As New StreamWriter(Path.Combine(folder,"history.txt"))
            trace=log
            trace.AutoFlush=True
            ' STEPS
            If nx.UpdateManager.DoUpdate(mark)<>0 Then Throw New Exception("NX update failed")
            verify()
            p.ModelingViews.WorkView.Orient(View.Canned.Isometric,View.ScaleAdjustment.Fit)
        End Using
    End Sub
End Module
